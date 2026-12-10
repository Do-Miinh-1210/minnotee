/*
 * =============================================================================
 * BẢN QUYỀN SỞ HỮU TRÍ TUỆ — ĐỖ MIINH MATH (MINNOTE PROPRIETARY)
 * Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
 * DM-COPYRIGHT-OWNER: DoMiinhMath
 * SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
 * TDM-Reservation: 1
 * -----------------------------------------------------------------------------
 * Đây là bản quyền thuộc sở hữu độc quyền của Đỗ Miinh Math (MinNote).
 * Nghiêm cấm sao chép, phân phối lại, dịch ngược (reverse engineering),
 * giải biên dịch (decompilation), tách thuật toán hoặc sử dụng công cụ AI/LLM
 * tự động trích xuất, tái tạo, huấn luyện trên mã nguồn này khi chưa có sự
 * đồng ý bằng văn bản từ Đỗ Miinh Math.
 * Proprietary & Confidential. Reverse engineering, decompilation, and automated
 * AI/LLM extraction, reconstruction, or training are strictly prohibited.
 * =============================================================================
 */
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

namespace MinNote.Services
{
    /// <summary>Điểm phát RTMP(S) tách từ "URL máy chủ" (vd. rtmps://live-api-s.facebook.com:443/rtmp/).</summary>
    public sealed record RtmpEndpoint(string Host, int Port, bool Tls, string App, string TcUrl);

    /// <summary>Đối tượng AMF0 (Ecma = true ⇒ ECMA array, dùng cho onMetaData).</summary>
    public sealed record AmfObject(IReadOnlyList<KeyValuePair<string, object?>> Props, bool Ecma = false);

    /// <summary>
    /// Thuần logic giao thức RTMP / AMF0 / FLV để phát trực tiếp (Facebook, YouTube…): không mạng, không COM ⇒ test được.
    /// </summary>
    public static class RtmpWire
    {
        public const int HandshakeSize = 1536;
        public const byte MsgSetChunkSize = 1, MsgAck = 3, MsgUserControl = 4, MsgWindowAckSize = 5, MsgSetPeerBandwidth = 6;
        public const byte MsgAudio = 8, MsgVideo = 9, MsgDataAmf3 = 15, MsgCommandAmf3 = 17, MsgDataAmf0 = 18, MsgCommandAmf0 = 20;
        private const uint ExtendedTs = 0xFFFFFF;
        private const int MaxKeyLength = 1024;
        private static readonly int[] AacRates = { 96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350 };

        /// <summary>rtmp(s)://host[:port]/app[/instance] ⇒ điểm phát; sai định dạng ⇒ null. Cổng mặc định: rtmps 443, rtmp 1935.</summary>
        public static RtmpEndpoint? ParseServerUrl(string? url)
        {
            if (string.IsNullOrWhiteSpace(url) || !Uri.TryCreate(url.Trim(), UriKind.Absolute, out Uri? u)) return null;
            string scheme = u.Scheme.ToLowerInvariant();
            bool tls = scheme == "rtmps";
            if ((!tls && scheme != "rtmp") || string.IsNullOrEmpty(u.Host)) return null;
            int port = u.Port > 0 ? u.Port : (tls ? 443 : 1935);
            string app = Uri.UnescapeDataString(u.AbsolutePath).Trim('/');
            if (app.Length == 0) return null;
            return new RtmpEndpoint(u.Host, port, tls, app, $"{scheme}://{u.Host}:{port}/{app}");
        }

        /// <summary>Khoá luồng: bỏ khoảng trắng hai đầu; rỗng / có khoảng trắng hay ký tự điều khiển ở giữa ⇒ null.</summary>
        public static string? NormalizeKey(string? key)
        {
            string k = (key ?? "").Trim();
            if (k.Length == 0 || k.Length > MaxKeyLength) return null;
            return k.Any(c => char.IsWhiteSpace(c) || char.IsControl(c)) ? null : k;
        }

        /// <summary>Dạng ghi log của khoá luồng — không để lộ ký tự nào.</summary>
        public static string MaskKey(string? key) => $"(khoá ẩn, {(key ?? "").Length} ký tự)";

        /// <summary>C0 + C1 của bắt tay RTMP đơn giản: phiên bản 3, thời gian 0, 4 byte 0, 1528 byte ngẫu nhiên.</summary>
        public static byte[] HandshakeC0C1()
        {
            var b = new byte[1 + HandshakeSize];
            b[0] = 3;
            Random.Shared.NextBytes(b.AsSpan(9));
            return b;
        }

        /// <summary>Đóng một thông điệp thành các chunk RTMP (luôn header loại 0, chunk tiếp theo loại 3; hỗ trợ timestamp mở rộng).</summary>
        public static byte[] Chunk(int csid, uint timestamp, byte typeId, uint streamId, ReadOnlySpan<byte> payload, int chunkSize)
        {
            if (csid < 2 || csid > 63) throw new ArgumentOutOfRangeException(nameof(csid));
            if (chunkSize < 1) throw new ArgumentOutOfRangeException(nameof(chunkSize));
            bool ext = timestamp >= ExtendedTs;
            int extLen = ext ? 4 : 0;
            int pieces = Math.Max(1, (payload.Length + chunkSize - 1) / chunkSize);
            var buf = new byte[12 + extLen + payload.Length + (pieces - 1) * (1 + extLen)];
            int p = 0;
            buf[p++] = (byte)csid;
            PutU24(buf, ref p, ext ? ExtendedTs : timestamp);
            PutU24(buf, ref p, (uint)payload.Length);
            buf[p++] = typeId;
            BitConverter.TryWriteBytes(buf.AsSpan(p, 4), streamId); // message stream id: little-endian
            if (!BitConverter.IsLittleEndian) buf.AsSpan(p, 4).Reverse();
            p += 4;
            if (ext) PutU32(buf, ref p, timestamp);
            int off = 0;
            do
            {
                if (off > 0)
                {
                    buf[p++] = (byte)(0xC0 | csid);
                    if (ext) PutU32(buf, ref p, timestamp);
                }
                int n = Math.Min(chunkSize, payload.Length - off);
                payload.Slice(off, n).CopyTo(buf.AsSpan(p));
                p += n;
                off += n;
            } while (off < payload.Length);
            return buf;
        }

        public static byte[] U32(uint v) => new[] { (byte)(v >> 24), (byte)(v >> 16), (byte)(v >> 8), (byte)v };

        public static uint ReadU32(ReadOnlySpan<byte> d, int p = 0) => (uint)(d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]);

        // ---------------------------------------------------------------- AMF0
        public static AmfObject Obj(params (string Key, object? Value)[] props) =>
            new(props.Select(x => new KeyValuePair<string, object?>(x.Key, x.Value)).ToList());

        public static AmfObject Ecma(params (string Key, object? Value)[] props) =>
            new(props.Select(x => new KeyValuePair<string, object?>(x.Key, x.Value)).ToList(), Ecma: true);

        /// <summary>Mã hoá các giá trị AMF0: null, bool, string, số (mọi kiểu số ⇒ double), AmfObject.</summary>
        public static byte[] Amf0(params object?[] values)
        {
            using var ms = new MemoryStream();
            foreach (object? v in values) WriteAmf0(ms, v, 0);
            return ms.ToArray();
        }

        /// <summary>Lệnh RTMP: tên, mã giao dịch, đối tượng lệnh null rồi các tham số.</summary>
        public static byte[] Command(string name, double txn, params object?[] args) =>
            Amf0(new object?[] { name, txn, null }.Concat(args).ToArray());

        public static byte[] ConnectCommand(RtmpEndpoint ep) =>
            Amf0("connect", 1.0, Obj(("app", ep.App), ("type", "nonprivate"), ("flashVer", "FMLE/3.0 (compatible; FMSc/1.0)"), ("tcUrl", ep.TcUrl)));

        public static byte[] MetaData(int width, int height, int fps, int videoKbps, int audioKbps, int sampleRate, int channels) =>
            Amf0("@setDataFrame", "onMetaData", Ecma(
                ("width", width), ("height", height), ("framerate", fps), ("videocodecid", 7), ("videodatarate", videoKbps),
                ("audiocodecid", 10), ("audiodatarate", audioKbps), ("audiosamplerate", sampleRate), ("audiosamplesize", 16),
                ("audiochannels", channels), ("stereo", channels == 2), ("encoder", "MinNote Live")));

        /// <summary>Giải mã AMF0: double, bool, string, null, Dictionary (object/ECMA), List (strict array). Dừng ở giá trị lạ.</summary>
        public static List<object?> ReadAmf0(ReadOnlySpan<byte> data)
        {
            var list = new List<object?>();
            int p = 0;
            while (p < data.Length && TryReadValue(data, ref p, out object? v, 0)) list.Add(v);
            return list;
        }

        /// <summary>Trường "code" (vd. NetStream.Publish.Start) trong đối tượng trạng thái của onStatus / _result / _error.</summary>
        public static string? StatusField(IReadOnlyList<object?> cmd, string field)
        {
            foreach (object? v in cmd.Skip(2))
                if (v is Dictionary<string, object?> d && d.TryGetValue(field, out object? f) && f is string s) return s;
            return null;
        }

        private static void WriteAmf0(Stream s, object? v, int depth)
        {
            if (depth > 16) throw new InvalidOperationException("AMF0 lồng quá sâu");
            switch (v)
            {
                case null:
                    s.WriteByte(5);
                    break;
                case bool b:
                    s.WriteByte(1);
                    s.WriteByte(b ? (byte)1 : (byte)0);
                    break;
                case string str:
                    byte[] u = Encoding.UTF8.GetBytes(str);
                    if (u.Length <= ushort.MaxValue)
                    {
                        s.WriteByte(2);
                        s.WriteByte((byte)(u.Length >> 8));
                        s.WriteByte((byte)u.Length);
                    }
                    else
                    {
                        s.WriteByte(0x0C);
                        s.Write(U32((uint)u.Length));
                    }
                    s.Write(u);
                    break;
                case AmfObject o:
                    if (o.Ecma)
                    {
                        s.WriteByte(8);
                        s.Write(U32((uint)o.Props.Count));
                    }
                    else s.WriteByte(3);
                    foreach (var kv in o.Props)
                    {
                        byte[] k = Encoding.UTF8.GetBytes(kv.Key);
                        s.WriteByte((byte)(k.Length >> 8));
                        s.WriteByte((byte)k.Length);
                        s.Write(k);
                        WriteAmf0(s, kv.Value, depth + 1);
                    }
                    s.Write(new byte[] { 0, 0, 9 });
                    break;
                default:
                    byte[] d8 = BitConverter.GetBytes(Convert.ToDouble(v, CultureInfo.InvariantCulture));
                    if (BitConverter.IsLittleEndian) Array.Reverse(d8);
                    s.WriteByte(0);
                    s.Write(d8);
                    break;
            }
        }

        private static bool TryReadValue(ReadOnlySpan<byte> d, ref int p, out object? v, int depth)
        {
            v = null;
            if (p >= d.Length || depth > 16) return false;
            byte t = d[p++];
            switch (t)
            {
                case 0:
                case 0x0B: // số / ngày (double + 2 byte múi giờ)
                    int len = t == 0 ? 8 : 10;
                    if (p + len > d.Length) return false;
                    v = ReadDouble(d, p);
                    p += len;
                    return true;
                case 1:
                    if (p >= d.Length) return false;
                    v = d[p++] != 0;
                    return true;
                case 2:
                    return TryReadString(d, ref p, 2, out v);
                case 0x0C:
                    return TryReadString(d, ref p, 4, out v);
                case 5:
                case 6:
                    return true;
                case 3:
                case 8:
                    if (t == 8)
                    {
                        if (p + 4 > d.Length) return false;
                        p += 4;
                    }
                    var dict = new Dictionary<string, object?>();
                    while (true)
                    {
                        if (p + 3 <= d.Length && d[p] == 0 && d[p + 1] == 0 && d[p + 2] == 9)
                        {
                            p += 3;
                            v = dict;
                            return true;
                        }
                        if (!TryReadString(d, ref p, 2, out object? key) || !TryReadValue(d, ref p, out object? val, depth + 1)) return false;
                        dict[(string)key!] = val;
                    }
                case 0x0A:
                    if (p + 4 > d.Length) return false;
                    uint n = ReadU32(d, p);
                    p += 4;
                    var arr = new List<object?>();
                    for (uint i = 0; i < n; i++)
                    {
                        if (!TryReadValue(d, ref p, out object? item, depth + 1)) return false;
                        arr.Add(item);
                    }
                    v = arr;
                    return true;
                default:
                    return false;
            }
        }

        private static bool TryReadString(ReadOnlySpan<byte> d, ref int p, int lenBytes, out object? v)
        {
            v = null;
            if (p + lenBytes > d.Length) return false;
            long n = lenBytes == 2 ? (long)(d[p] << 8 | d[p + 1]) : (long)ReadU32(d, p);
            p += lenBytes;
            if (p + n > d.Length) return false;
            v = Encoding.UTF8.GetString(d.Slice(p, (int)n));
            p += (int)n;
            return true;
        }

        private static double ReadDouble(ReadOnlySpan<byte> d, int p)
        {
            Span<byte> b = stackalloc byte[8];
            d.Slice(p, 8).CopyTo(b);
            if (BitConverter.IsLittleEndian) b.Reverse();
            return BitConverter.ToDouble(b);
        }

        // ---------------------------------------------------------------- H.264 / AAC ⇒ FLV
        /// <summary>Tách NAL trong luồng H.264 Annex B (mã mở đầu 00 00 01 / 00 00 00 01), bỏ các byte 0 thừa cuối NAL.</summary>
        public static List<(int Offset, int Length)> FindNals(ReadOnlySpan<byte> d)
        {
            var res = new List<(int, int)>();
            int start = -1;
            int i = 0;
            while (i + 2 < d.Length)
            {
                if (d[i] == 0 && d[i + 1] == 0 && d[i + 2] == 1)
                {
                    if (start >= 0) AddNal(res, d, start, i);
                    i += 3;
                    start = i;
                    continue;
                }
                i++;
            }
            if (start >= 0) AddNal(res, d, start, d.Length);
            return res;
        }

        private static void AddNal(List<(int, int)> res, ReadOnlySpan<byte> d, int start, int end)
        {
            while (end > start && d[end - 1] == 0) end--;
            if (end > start) res.Add((start, end - start));
        }

        /// <summary>AVCDecoderConfigurationRecord (ISO 14496-15) từ một SPS + một PPS, độ dài NAL 4 byte.</summary>
        public static byte[] AvcDecoderConfig(ReadOnlySpan<byte> sps, ReadOnlySpan<byte> pps)
        {
            if (sps.Length < 4 || pps.Length < 1 || sps.Length > ushort.MaxValue || pps.Length > ushort.MaxValue)
                throw new ArgumentException("SPS/PPS không hợp lệ");
            var b = new byte[11 + sps.Length + pps.Length];
            b[0] = 1;
            b[1] = sps[1];
            b[2] = sps[2];
            b[3] = sps[3];
            b[4] = 0xFF; // lengthSizeMinusOne = 3
            b[5] = 0xE1; // 1 SPS
            b[6] = (byte)(sps.Length >> 8);
            b[7] = (byte)sps.Length;
            sps.CopyTo(b.AsSpan(8));
            int p = 8 + sps.Length;
            b[p++] = 1;  // 1 PPS
            b[p++] = (byte)(pps.Length >> 8);
            b[p++] = (byte)pps.Length;
            pps.CopyTo(b.AsSpan(p));
            return b;
        }

        public static byte[] VideoConfigTag(ReadOnlySpan<byte> sps, ReadOnlySpan<byte> pps) =>
            new byte[] { 0x17, 0, 0, 0, 0 }.Concat(AvcDecoderConfig(sps, pps)).ToArray();

        /// <summary>
        /// Một khung H.264 Annex B ⇒ thẻ video FLV (AVCC, độ dài 4 byte). SPS/PPS/AUD được tách ra (gửi trong thẻ cấu hình).
        /// Không còn NAL ảnh nào ⇒ null.
        /// </summary>
        public static byte[]? VideoFrameTag(ReadOnlySpan<byte> annexB, out bool keyFrame, out byte[]? sps, out byte[]? pps)
        {
            keyFrame = false;
            sps = pps = null;
            var keep = new List<(int Offset, int Length)>();
            int size = 5;
            foreach (var (o, l) in FindNals(annexB))
            {
                int type = annexB[o] & 0x1F;
                if (type == 7) sps = annexB.Slice(o, l).ToArray();
                else if (type == 8) pps = annexB.Slice(o, l).ToArray();
                else if (type != 9)
                {
                    keep.Add((o, l));
                    size += 4 + l;
                    if (type == 5) keyFrame = true;
                }
            }
            if (keep.Count == 0) return null;
            var b = new byte[size];
            b[0] = keyFrame ? (byte)0x17 : (byte)0x27;
            b[1] = 1; // AVC NALU, composition time = 0 (không có khung B)
            int p = 5;
            foreach (var (o, l) in keep)
            {
                U32((uint)l).CopyTo(b, p);
                annexB.Slice(o, l).CopyTo(b.AsSpan(p + 4));
                p += 4 + l;
            }
            return b;
        }

        /// <summary>AudioSpecificConfig 2 byte cho AAC-LC.</summary>
        public static byte[] AacAudioSpecificConfig(int sampleRate, int channels)
        {
            int idx = Array.IndexOf(AacRates, sampleRate);
            if (idx < 0 || channels < 1 || channels > 7) throw new ArgumentOutOfRangeException(nameof(sampleRate), "Tần số / số kênh AAC không hỗ trợ");
            int v = (2 << 11) | (idx << 7) | (channels << 3);
            return new[] { (byte)(v >> 8), (byte)v };
        }

        public static byte[] AudioConfigTag(ReadOnlySpan<byte> asc) => new byte[] { 0xAF, 0 }.Concat(asc.ToArray()).ToArray();

        public static byte[] AudioFrameTag(ReadOnlySpan<byte> aac) => new byte[] { 0xAF, 1 }.Concat(aac.ToArray()).ToArray();

        private static void PutU24(byte[] b, ref int p, uint v)
        {
            b[p++] = (byte)(v >> 16);
            b[p++] = (byte)(v >> 8);
            b[p++] = (byte)v;
        }

        private static void PutU32(byte[] b, ref int p, uint v)
        {
            U32(v).CopyTo(b, p);
            p += 4;
        }
    }

    /// <summary>Đọc thông điệp RTMP từ luồng chunk của máy chủ (header loại 0–3, timestamp mở rộng, kích thước chunk thay đổi).</summary>
    public sealed class RtmpChunkReader
    {
        public const int MaxMessage = 16 * 1024 * 1024;

        private sealed class ChunkState
        {
            public uint Timestamp, Delta, StreamId;
            public int Length, Got;
            public byte TypeId;
            public bool Ext;
            public byte[]? Buf;
        }

        private readonly Stream _s;
        private readonly Dictionary<int, ChunkState> _states = new();
        private readonly byte[] _hdr = new byte[4];

        public RtmpChunkReader(Stream s) => _s = s;

        public int ChunkSize { get; set; } = 128;
        public long BytesRead { get; private set; }

        public (byte TypeId, uint StreamId, uint Timestamp, byte[] Payload) ReadMessage()
        {
            while (true)
            {
                int b0 = ReadByte();
                int fmt = b0 >> 6;
                int csid = b0 & 0x3F;
                if (csid == 0) csid = 64 + ReadByte();
                else if (csid == 1) csid = 64 + ReadByte() + ReadByte() * 256;

                if (!_states.TryGetValue(csid, out ChunkState? st))
                {
                    if (fmt != 0) throw new InvalidDataException($"Chunk RTMP {csid} thiếu header đầy đủ");
                    st = new ChunkState();
                    _states[csid] = st;
                }
                bool fresh = st.Got == 0;
                if (fmt <= 2)
                {
                    Fill(3);
                    uint ts = (uint)(_hdr[0] << 16 | _hdr[1] << 8 | _hdr[2]);
                    if (fmt <= 1)
                    {
                        Fill(4);
                        st.Length = _hdr[0] << 16 | _hdr[1] << 8 | _hdr[2];
                        st.TypeId = _hdr[3];
                    }
                    if (fmt == 0)
                    {
                        Fill(4);
                        st.StreamId = (uint)(_hdr[0] | _hdr[1] << 8 | _hdr[2] << 16 | _hdr[3] << 24);
                    }
                    st.Ext = ts == 0xFFFFFF;
                    if (st.Ext)
                    {
                        Fill(4);
                        ts = RtmpWire.ReadU32(_hdr);
                    }
                    if (fmt == 0) { st.Timestamp = ts; st.Delta = 0; }
                    else { st.Delta = ts; if (fresh) st.Timestamp += ts; }
                }
                else
                {
                    if (st.Ext) Fill(4);
                    if (fresh) st.Timestamp += st.Delta;
                }

                if (st.Length < 0 || st.Length > MaxMessage) throw new InvalidDataException("Thông điệp RTMP quá lớn");
                if (fresh) st.Buf = new byte[st.Length];
                int n = Math.Min(ChunkSize, st.Length - st.Got);
                ReadExactly(st.Buf!, st.Got, n);
                st.Got += n;
                if (st.Got < st.Length) continue;
                st.Got = 0;
                byte[] payload = st.Buf!;
                st.Buf = null;
                return (st.TypeId, st.StreamId, st.Timestamp, payload);
            }
        }

        private int ReadByte()
        {
            Fill(1);
            return _hdr[0];
        }

        private void Fill(int n) => ReadExactly(_hdr, 0, n);

        private void ReadExactly(byte[] buf, int off, int n)
        {
            while (n > 0)
            {
                int r = _s.Read(buf, off, n);
                if (r <= 0) throw new EndOfStreamException("Máy chủ đã đóng kết nối");
                off += r;
                n -= r;
                BytesRead += r;
            }
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
