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
using System.IO;
using System.Net.Security;
using System.Net.Sockets;
using System.Threading;

namespace MinNote.Services
{
    /// <summary>Máy chủ từ chối (khoá luồng sai / hết hạn, ứng dụng sai…) — không nên tự nối lại.</summary>
    public sealed class RtmpRejectedException : IOException
    {
        public RtmpRejectedException(string message) : base(message) { }
    }

    /// <summary>
    /// Kết nối RTMP / RTMPS (TLS, kiểm chứng chứng chỉ mặc định của Windows) tới máy chủ phát trực tiếp và đẩy thẻ FLV.
    /// Ghi chặn (timeout 10 s) ⇒ mạng chết thì ném IOException cho phiên phát tự nối lại.
    /// </summary>
    public sealed class RtmpPublisher : IDisposable
    {
        private const int OutChunkSize = 4096;
        private const int CsControl = 2, CsCommand = 3, CsAudio = 4, CsData = 5, CsVideo = 6;
        private const int SetupTimeoutMs = 15000;
        private const int SendTimeoutMs = 10000;
        private const int CloseTimeoutMs = 2000;
        private const int MaxSetupMessages = 500;
        private const uint ClientAckWindow = 2_500_000;

        private readonly object _writeLock = new();
        private readonly TcpClient _tcp;
        private readonly Stream _stream;
        private readonly RtmpChunkReader _reader;
        private Thread? _readThread;
        private int _outChunk = 128;
        private uint _streamId;
        private string _key = "";
        private string? _connectCode;
        private uint _ackWindow;
        private long _lastAck;
        private long _bytesSent;
        private volatile bool _closed;
        private volatile string? _fault;

        private RtmpPublisher(TcpClient tcp, Stream stream)
        {
            _tcp = tcp;
            _stream = stream;
            _reader = new RtmpChunkReader(stream);
        }

        public long BytesSent => Interlocked.Read(ref _bytesSent);

        /// <summary>Lý do máy chủ ngắt (do luồng nhận phát hiện); null = kết nối vẫn ổn.</summary>
        public string? Fault => _fault;

        /// <summary>Kết nối + publish khoá luồng; trả về khi máy chủ báo NetStream.Publish.Start.</summary>
        public static RtmpPublisher Connect(RtmpEndpoint ep, string key, CancellationToken ct)
        {
            RtmpPublisher pub = Open(ep, ct);
            try
            {
                pub.Publish(key);
                pub.StartReader();
                return pub;
            }
            catch
            {
                pub.Dispose();
                throw;
            }
        }

        /// <summary>Chỉ bắt tay + lệnh connect (không phát gì) ⇒ mã trạng thái máy chủ, vd. NetConnection.Connect.Success.</summary>
        public static string Probe(RtmpEndpoint ep, CancellationToken ct)
        {
            using RtmpPublisher pub = Open(ep, ct);
            return pub._connectCode ?? "";
        }

        private static RtmpPublisher Open(RtmpEndpoint ep, CancellationToken ct)
        {
            var tcp = new TcpClient { NoDelay = true, SendTimeout = SendTimeoutMs, ReceiveTimeout = SetupTimeoutMs };
            RtmpPublisher? pub = null;
            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(SetupTimeoutMs);
                tcp.ConnectAsync(ep.Host, ep.Port, cts.Token).AsTask().GetAwaiter().GetResult();
                Stream s = tcp.GetStream();
                if (ep.Tls)
                {
                    var ssl = new SslStream(s, leaveInnerStreamOpen: false);
                    s = ssl;
                    ssl.AuthenticateAsClientAsync(new SslClientAuthenticationOptions { TargetHost = ep.Host }, cts.Token).GetAwaiter().GetResult();
                }
                pub = new RtmpPublisher(tcp, s);
                pub.Handshake();
                pub.ConnectApp(ep);
                return pub;
            }
            catch
            {
                if (pub != null) pub.Dispose();
                else tcp.Dispose();
                throw;
            }
        }

        private void Handshake()
        {
            WriteRaw(RtmpWire.HandshakeC0C1());
            var s0s1 = new byte[1 + RtmpWire.HandshakeSize];
            ReadRaw(s0s1);
            if (s0s1[0] != 3) throw new InvalidDataException($"Máy chủ không nói giao thức RTMP (phiên bản {s0s1[0]})");
            WriteRaw(s0s1.AsSpan(1)); // C2 = S1
            ReadRaw(new byte[RtmpWire.HandshakeSize]); // S2
            Send(CsControl, 0, RtmpWire.MsgSetChunkSize, 0, RtmpWire.U32(OutChunkSize));
            _outChunk = OutChunkSize;
        }

        private void ConnectApp(RtmpEndpoint ep)
        {
            Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.ConnectCommand(ep));
            List<object?> res = WaitResult(1);
            _connectCode = RtmpWire.StatusField(res, "code") ?? "NetConnection.Connect.Success";
        }

        private void Publish(string key)
        {
            _key = key;
            Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.Command("releaseStream", 2, key));
            Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.Command("FCPublish", 3, key));
            Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.Command("createStream", 4));
            List<object?> res = WaitResult(4);
            _streamId = res.Count > 3 && res[3] is double id && id >= 1 && id < uint.MaxValue ? (uint)id : 1;
            Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, _streamId, RtmpWire.Command("publish", 5, key, "live"));
            for (int i = 0; i < MaxSetupMessages; i++)
            {
                List<object?>? cmd = ReadCommand();
                if (cmd == null || cmd.Count == 0 || cmd[0] as string != "onStatus") continue;
                string code = RtmpWire.StatusField(cmd, "code") ?? "";
                if (code == "NetStream.Publish.Start") return;
                if (RtmpWire.StatusField(cmd, "level") == "error" || code.Contains("Fail") || code.Contains("BadName") || code.Contains("Reject"))
                    throw new RtmpRejectedException(Describe(cmd, code));
            }
            throw new IOException("Máy chủ không xác nhận bắt đầu phát");
        }

        /// <summary>Chờ _result của giao dịch txn; _error ⇒ RtmpRejectedException.</summary>
        private List<object?> WaitResult(double txn)
        {
            for (int i = 0; i < MaxSetupMessages; i++)
            {
                List<object?>? cmd = ReadCommand();
                if (cmd == null || cmd.Count < 2 || cmd[1] is not double t || t != txn) continue;
                string name = cmd[0] as string ?? "";
                if (name == "_result") return cmd;
                if (name == "_error") throw new RtmpRejectedException(Describe(cmd, "từ chối kết nối"));
            }
            throw new IOException("Máy chủ không trả lời lệnh RTMP");
        }

        private static string Describe(List<object?> cmd, string fallback)
        {
            string? desc = RtmpWire.StatusField(cmd, "description");
            string? code = RtmpWire.StatusField(cmd, "code");
            return string.IsNullOrWhiteSpace(desc) ? (code ?? fallback) : $"{code}: {desc}";
        }

        /// <summary>Đọc một thông điệp: điều khiển thì xử lý luôn và trả null; lệnh AMF thì trả danh sách giá trị.</summary>
        private List<object?>? ReadCommand()
        {
            var (type, _, _, payload) = _reader.ReadMessage();
            HandleControl(type, payload);
            if (type == RtmpWire.MsgCommandAmf0) return RtmpWire.ReadAmf0(payload);
            if (type == RtmpWire.MsgCommandAmf3 && payload.Length > 0) return RtmpWire.ReadAmf0(payload.AsSpan(1));
            return null;
        }

        private void HandleControl(byte type, byte[] p)
        {
            switch (type)
            {
                case RtmpWire.MsgSetChunkSize when p.Length >= 4:
                    int size = (int)(RtmpWire.ReadU32(p) & 0x7FFFFFFF);
                    if (size >= 1 && size <= RtmpChunkReader.MaxMessage) _reader.ChunkSize = size;
                    break;
                case RtmpWire.MsgUserControl when p.Length >= 6 && p[0] == 0 && p[1] == 6: // PingRequest ⇒ PingResponse
                    Send(CsControl, 0, RtmpWire.MsgUserControl, 0, new byte[] { 0, 7, p[2], p[3], p[4], p[5] });
                    break;
                case RtmpWire.MsgWindowAckSize when p.Length >= 4:
                    _ackWindow = RtmpWire.ReadU32(p);
                    break;
                case RtmpWire.MsgSetPeerBandwidth:
                    Send(CsControl, 0, RtmpWire.MsgWindowAckSize, 0, RtmpWire.U32(ClientAckWindow));
                    break;
            }
            long read = _reader.BytesRead;
            if (_ackWindow > 0 && read - _lastAck >= _ackWindow)
            {
                _lastAck = read;
                Send(CsControl, 0, RtmpWire.MsgAck, 0, RtmpWire.U32((uint)read));
            }
        }

        private void StartReader()
        {
            _tcp.ReceiveTimeout = 0; // đang phát: máy chủ có thể im lặng rất lâu
            _readThread = new Thread(ReadLoop) { IsBackground = true, Name = "MinNote-LiveStreamRead" };
            _readThread.Start();
        }

        private void ReadLoop()
        {
            try
            {
                while (!_closed)
                {
                    List<object?>? cmd = ReadCommand();
                    if (cmd != null && cmd.Count > 0 && cmd[0] as string == "onStatus" && RtmpWire.StatusField(cmd, "level") == "error")
                        _fault = Describe(cmd, "máy chủ báo lỗi");
                }
            }
            catch (Exception ex)
            {
                if (!_closed) _fault = ex is EndOfStreamException ? "Máy chủ đã đóng kết nối" : ex.Message;
            }
        }

        public void SendMetadata(byte[] amf) => Send(CsData, 0, RtmpWire.MsgDataAmf0, _streamId, amf);

        public void SendVideo(uint timestampMs, byte[] tag) => Send(CsVideo, timestampMs, RtmpWire.MsgVideo, _streamId, tag);

        public void SendAudio(uint timestampMs, byte[] tag) => Send(CsAudio, timestampMs, RtmpWire.MsgAudio, _streamId, tag);

        private void Send(int csid, uint ts, byte type, uint streamId, ReadOnlySpan<byte> payload)
        {
            byte[] bytes;
            lock (_writeLock)
            {
                bytes = RtmpWire.Chunk(csid, ts, type, streamId, payload, _outChunk);
                _stream.Write(bytes);
                _stream.Flush();
            }
            Interlocked.Add(ref _bytesSent, bytes.Length);
        }

        private void WriteRaw(ReadOnlySpan<byte> data)
        {
            lock (_writeLock)
            {
                _stream.Write(data);
                _stream.Flush();
            }
        }

        private void ReadRaw(byte[] buf)
        {
            int off = 0;
            while (off < buf.Length)
            {
                int r = _stream.Read(buf, off, buf.Length - off);
                if (r <= 0) throw new EndOfStreamException("Máy chủ đóng kết nối khi bắt tay RTMP");
                off += r;
            }
        }

        public void Dispose()
        {
            if (_closed) return;
            _closed = true;
            if (_streamId != 0 && _fault == null)
            {
                // Báo máy chủ kết thúc buổi phát ngay (Facebook dừng phiên live thay vì chờ hết thời gian chờ)
                try
                {
                    _tcp.SendTimeout = CloseTimeoutMs;
                    Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.Command("FCUnpublish", 6, _key));
                    Send(CsCommand, 0, RtmpWire.MsgCommandAmf0, 0, RtmpWire.Command("deleteStream", 7, (double)_streamId));
                }
                catch { }
            }
            try { _stream.Dispose(); } catch { }
            try { _tcp.Dispose(); } catch { }
            Thread? t = _readThread;
            if (t != null && t != Thread.CurrentThread) t.Join(CloseTimeoutMs);
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
