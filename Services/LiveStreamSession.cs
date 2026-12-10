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
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

namespace MinNote.Services
{
    public sealed record LiveStreamOptions(string ServerUrl, string StreamKey, int Width, int Height, int VideoKbps, bool Mic,
        int Fps = 30, int AudioKbps = 128)
    {
        // Không để khoá luồng lọt vào log qua ToString mặc định của record
        public override string ToString() =>
            $"LiveStreamOptions {{ ServerUrl = {ServerUrl}, StreamKey = {RtmpWire.MaskKey(StreamKey)}, {Width}x{Height}@{Fps}, {VideoKbps} kbps, Mic = {Mic} }}";
    }

    public enum LiveStreamState { Connecting, Live, Reconnecting, Stopped, Failed }

    /// <summary>
    /// Một buổi phát trực tiếp: nhận khung của cửa sổ "MinNote — Live" (PushFrame), co về 720p/1080p có viền cùng màu trang,
    /// mã hoá H.264 + AAC (micro hoặc im lặng — Facebook cần có tiếng) theo đồng hồ riêng 30 hình/giây rồi đẩy RTMPS.
    /// Khung đóng băng / không đổi ⇒ vẫn phát lại khung cuối. Rớt mạng sau khi đã lên sóng ⇒ tự nối lại.
    /// </summary>
    public sealed class LiveStreamSession : IDisposable
    {
        public const int SampleRate = 48000, Channels = 2;
        private const int BytesPerFrame = Channels * 2;
        private const int AudioLeadMs = 100;     // giữ ~100 ms tiếng micro làm đệm để không hụt tiếng
        private const int RingMs = 300;
        private const int MaxReconnects = 6;
        private const int MaxAudioBurstMs = 2000;
        private const int MicRetryMs = 10_000;
        private const uint HALFTONE = 4, SRCCOPY = 0x00CC0020;

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFOHEADER
        {
            public uint biSize;
            public int biWidth, biHeight;
            public ushort biPlanes, biBitCount;
            public uint biCompression, biSizeImage;
            public int biXPelsPerMeter, biYPelsPerMeter;
            public uint biClrUsed, biClrImportant;
        }

        private struct Dib { public IntPtr Dc, Bmp, Old, Bits; public int W, H; }

        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFOHEADER bmi, uint usage, out IntPtr bits, IntPtr section, uint offset);
        [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
        [DllImport("gdi32.dll")] private static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateSolidBrush(uint colorRef);
        [DllImport("gdi32.dll")] private static extern int SetStretchBltMode(IntPtr hdc, uint mode);
        [DllImport("gdi32.dll")] private static extern bool SetBrushOrgEx(IntPtr hdc, int x, int y, IntPtr prev);
        [DllImport("gdi32.dll")] private static extern bool StretchBlt(IntPtr dst, int xd, int yd, int wd, int hd, IntPtr src, int xs, int ys, int ws, int hs, uint rop);
        [DllImport("gdi32.dll")] private static extern bool GdiFlush();
        [DllImport("user32.dll")] private static extern int FillRect(IntPtr hdc, ref RECT rect, IntPtr brush);
        [DllImport("kernel32.dll", EntryPoint = "RtlMoveMemory")] private static extern void CopyMemory(IntPtr dest, IntPtr src, UIntPtr count);

        private readonly LiveStreamOptions _opt;
        private readonly RtmpEndpoint _endpoint;
        private readonly Action<string> _log;
        private readonly ManualResetEvent _stopEvent = new(false);
        private readonly CancellationTokenSource _cts = new();
        private readonly object _frameLock = new();
        private readonly object _stateLock = new();
        private readonly PcmRing _ring = new(SampleRate * BytesPerFrame * RingMs / 1000);
        private readonly byte[] _bgra;
        private readonly byte[] _nv12;
        private Dib _src, _dst;
        private bool _dirty = true;
        private bool _gdiFreed;
        private uint _bg = 0xFFFFFF;
        private Thread? _worker;
        private volatile bool _stopping;
        private volatile bool _micOn;
        private bool _everLive;
        private LiveStreamState _state = LiveStreamState.Connecting;
        private string _message = "Đang kết nối…";
        private long _liveSinceMs = -1;
        private long _micRetryAtMs;
        private int _kbps;
        private readonly Stopwatch _clock = new();

        public LiveStreamSession(LiveStreamOptions opt, Action<string> log)
        {
            if (opt.Width < 16 || opt.Height < 16 || opt.Width % 2 != 0 || opt.Height % 2 != 0) throw new ArgumentException("Kích thước phát phải chẵn");
            _endpoint = RtmpWire.ParseServerUrl(opt.ServerUrl) ?? throw new ArgumentException("URL máy chủ không hợp lệ");
            if (RtmpWire.NormalizeKey(opt.StreamKey) is not string key) throw new ArgumentException("Khoá luồng không hợp lệ");
            _opt = opt with { StreamKey = key };
            _log = log;
            _micOn = opt.Mic;
            _bgra = new byte[opt.Width * opt.Height * 4];
            _nv12 = new byte[opt.Width * opt.Height * 3 / 2];
            if (!CreateDib(ref _dst, opt.Width, opt.Height)) throw new InvalidOperationException("Không tạo được bộ đệm khung phát");
        }

        /// <summary>Bật/tắt tiếng micro ngay khi đang phát (tắt ⇒ gửi im lặng).</summary>
        public bool MicOn
        {
            get => _micOn;
            set => _micOn = value;
        }

        public (LiveStreamState State, string Message, TimeSpan LiveFor, int Kbps) Snapshot()
        {
            lock (_stateLock)
            {
                var liveFor = _liveSinceMs >= 0 ? TimeSpan.FromMilliseconds(_clock.ElapsedMilliseconds - _liveSinceMs) : TimeSpan.Zero;
                return (_state, _message, liveFor, _kbps);
            }
        }

        public void Start()
        {
            if (_worker != null) return;
            _clock.Start();
            _worker = new Thread(Run) { IsBackground = true, Name = "MinNote-LiveStream", Priority = ThreadPriority.AboveNormal };
            _worker.SetApartmentState(ApartmentState.MTA);
            _worker.Start();
        }

        /// <summary>Dừng không chặn: luồng phát tự kết thúc buổi phát với máy chủ rồi chuyển sang Stopped.</summary>
        public void Stop()
        {
            _stopping = true;
            _stopEvent.Set();
            try { _cts.Cancel(); } catch { }
        }

        /// <summary>Gọi từ luồng giao diện sau mỗi lần cửa sổ Live chụp khung (BGRA top-down, stride w*4).</summary>
        public void PushFrame(IntPtr bgra, int w, int h, uint bgRgb)
        {
            if (_stopping || bgra == IntPtr.Zero || w < 2 || h < 2 || w > 8192 || h > 8192) return;
            lock (_frameLock)
            {
                if (_gdiFreed) return;
                if ((_src.W != w || _src.H != h) && !CreateDib(ref _src, w, h)) return;
                CopyMemory(_src.Bits, bgra, (UIntPtr)((long)w * h * 4));
                _bg = bgRgb & 0xFFFFFF;
                _dirty = true;
            }
        }

        // ------------------------------------------------------------------ luồng phát
        private void Run()
        {
            bool mfStarted = false;
            MicCapture? mic = null;
            try
            {
                Mf.Check(Mf.MFStartup(Mf.Version, 0), "MFStartup");
                mfStarted = true;
                int attempt = 0;
                while (!_stopping)
                {
                    SetState(attempt == 0 ? LiveStreamState.Connecting : LiveStreamState.Reconnecting,
                        attempt == 0 ? "Đang kết nối tới máy chủ…" : $"Đang nối lại (lần {attempt}/{MaxReconnects})…");
                    try
                    {
                        _log($"[LiveStream] Kết nối {(_endpoint.Tls ? "rtmps" : "rtmp")}://{_endpoint.Host}:{_endpoint.Port}/{_endpoint.App} khoá {RtmpWire.MaskKey(_opt.StreamKey)}");
                        using RtmpPublisher pub = RtmpPublisher.Connect(_endpoint, _opt.StreamKey, _cts.Token);
                        attempt = 0;
                        StreamLoop(pub, ref mic);
                    }
                    catch (Exception ex) when (!_stopping && ex is not COMException)
                    {
                        string why = Friendly(ex);
                        _log($"[LiveStream] Lỗi kết nối: {why}");
                        if (!_everLive || ex is RtmpRejectedException || ++attempt > MaxReconnects)
                        {
                            SetState(LiveStreamState.Failed, why);
                            return;
                        }
                        SetState(LiveStreamState.Reconnecting, $"Mất kết nối ({why}) — thử lại lần {attempt}/{MaxReconnects}…");
                        _stopEvent.WaitOne(Math.Min(10_000, 1500 * attempt));
                    }
                }
                SetState(LiveStreamState.Stopped, "Đã dừng phát.");
            }
            catch (Exception ex)
            {
                string why = ex is COMException ? $"Không mã hoá được video/âm thanh ({ex.Message}). Máy Windows N cần cài Media Feature Pack." : Friendly(ex);
                _log($"[LiveStream] Dừng vì lỗi: {ex}");
                SetState(_stopping ? LiveStreamState.Stopped : LiveStreamState.Failed, _stopping ? "Đã dừng phát." : why);
            }
            finally
            {
                mic?.Dispose();
                if (mfStarted) Mf.MFShutdown();
                FreeGdi();
                _log("[LiveStream] Đã kết thúc luồng phát");
            }
        }

        private void StreamLoop(RtmpPublisher pub, ref MicCapture? mic)
        {
            int fps = _opt.Fps;
            using var video = new H264Encoder(_opt.Width, _opt.Height, fps, _opt.VideoKbps, fps * 2, _log); // khung khoá mỗi 2 s (Facebook ≤ 4 s)
            using var audio = new AacEncoder(SampleRate, Channels, _opt.AudioKbps);
            pub.SendMetadata(RtmpWire.MetaData(_opt.Width, _opt.Height, fps, _opt.VideoKbps, _opt.AudioKbps, SampleRate, Channels));
            pub.SendAudio(0, RtmpWire.AudioConfigTag(RtmpWire.AacAudioSpecificConfig(SampleRate, Channels)));

            long baseMs = _clock.ElapsedMilliseconds;
            long frameNo = 0, samplesFed = 0;
            byte[]? sentSps = null, sentPps = null;
            bool gotKey = false;
            byte[] pcm = Array.Empty<byte>();
            long statMs = 0, statBytes = pub.BytesSent;
            lock (_frameLock) _dirty = true; // phiên mới: dựng lại khung đầu
            _ring.Clear();
            _everLive = true;
            lock (_stateLock) if (_liveSinceMs < 0) _liveSinceMs = _clock.ElapsedMilliseconds;
            SetState(LiveStreamState.Live, "Đang phát trực tiếp");
            _log($"[LiveStream] Đã lên sóng {_opt.Width}x{_opt.Height} {fps} hình/giây {_opt.VideoKbps} kbps");

            while (!_stopping)
            {
                if (pub.Fault is string fault) throw new IOException(fault);
                long now = _clock.ElapsedMilliseconds - baseMs;
                long due = frameNo * 1000 / fps;
                if (due > now)
                {
                    if (_stopEvent.WaitOne((int)Math.Min(due - now, 1000))) break;
                    continue;
                }
                if (now - due > 3000 / fps) frameNo = now * fps / 1000; // trễ (mạng / CPU) ⇒ bỏ khung, bám lại đồng hồ
                due = frameNo * 1000 / fps;

                if (_micOn && mic == null && _clock.ElapsedMilliseconds >= _micRetryAtMs)
                {
                    mic = MicCapture.TryStart(SampleRate, Channels, _ring, _log);
                    if (mic == null) _micRetryAtMs = _clock.ElapsedMilliseconds + MicRetryMs; // không có micro ⇒ thử lại sau, khỏi dội log
                }
                long want = Math.Max(0, (now - AudioLeadMs) * SampleRate / 1000);
                if (want - samplesFed > SampleRate * MaxAudioBurstMs / 1000) samplesFed = want - SampleRate * MaxAudioBurstMs / 1000;
                if (want > samplesFed)
                {
                    int bytes = (int)(want - samplesFed) * BytesPerFrame;
                    if (pcm.Length < bytes) pcm = new byte[bytes];
                    int got = _ring.Read(pcm, bytes);
                    if (!_micOn || mic == null) got = 0; // tắt micro ⇒ im lặng (vẫn rút bỏ dữ liệu cũ khỏi bộ đệm)
                    Array.Clear(pcm, got, bytes - got);
                    long t0 = samplesFed * 10_000_000 / SampleRate;
                    foreach (var (aac, t) in audio.Encode(pcm, bytes, t0, (want - samplesFed) * 10_000_000 / SampleRate))
                        pub.SendAudio((uint)(t / 10_000), RtmpWire.AudioFrameTag(aac));
                    samplesFed = want;
                }

                ComposeFrame();
                foreach (var (h264, t) in video.Encode(_nv12, due * 10_000, 10_000_000 / fps))
                {
                    byte[]? tag = RtmpWire.VideoFrameTag(h264, out bool key, out byte[]? sps, out byte[]? pps);
                    uint ts = (uint)(t / 10_000);
                    if (sps != null && pps != null && !(Same(sps, sentSps) && Same(pps, sentPps)))
                    {
                        pub.SendVideo(ts, RtmpWire.VideoConfigTag(sps, pps));
                        sentSps = sps;
                        sentPps = pps;
                    }
                    if (tag == null || sentSps == null) continue;
                    if (!gotKey && !key) continue; // người xem cần bắt đầu từ khung khoá
                    gotKey = true;
                    pub.SendVideo(ts, tag);
                }
                frameNo++;

                if (now - statMs >= 1000)
                {
                    long sent = pub.BytesSent;
                    lock (_stateLock) _kbps = (int)((sent - statBytes) * 8 / Math.Max(1, now - statMs));
                    statMs = now;
                    statBytes = sent;
                }
            }
        }

        private static bool Same(byte[] a, byte[]? b) => b != null && a.AsSpan().SequenceEqual(b);

        private static string Friendly(Exception ex) => ex switch
        {
            RtmpRejectedException r => $"Máy chủ từ chối: {r.Message}. Kiểm tra lại khoá luồng (có thể đã hết hạn — tạo khoá mới trên Facebook).",
            OperationCanceledException => "Hết thời gian chờ máy chủ phản hồi.",
            System.Net.Sockets.SocketException s => $"Không kết nối được máy chủ ({s.SocketErrorCode}). Kiểm tra mạng / URL máy chủ.",
            System.Security.Authentication.AuthenticationException => "Bắt tay bảo mật TLS thất bại (rtmps). Kiểm tra URL máy chủ và giờ hệ thống.",
            IOException io when io.InnerException is System.Net.Sockets.SocketException => "Mạng bị ngắt.",
            _ => ex.Message
        };

        private void SetState(LiveStreamState s, string msg)
        {
            lock (_stateLock)
            {
                _state = s;
                _message = msg;
                if (s != LiveStreamState.Live) _kbps = 0;
            }
        }

        // ------------------------------------------------------------------ khung hình
        private void ComposeFrame()
        {
            lock (_frameLock)
            {
                if (!_dirty || _gdiFreed) return;
                var rc = new RECT { Right = _dst.W, Bottom = _dst.H };
                IntPtr brush = CreateSolidBrush(ColorRef(_bg));
                FillRect(_dst.Dc, ref rc, brush);
                DeleteObject(brush);
                if (_src.Dc != IntPtr.Zero)
                {
                    var (x, y, w, h) = FitRect(_src.W, _src.H, _dst.W, _dst.H);
                    SetStretchBltMode(_dst.Dc, HALFTONE);
                    SetBrushOrgEx(_dst.Dc, 0, 0, IntPtr.Zero);
                    StretchBlt(_dst.Dc, x, y, w, h, _src.Dc, 0, 0, _src.W, _src.H, SRCCOPY);
                }
                GdiFlush();
                Marshal.Copy(_dst.Bits, _bgra, 0, _bgra.Length);
                _dirty = false;
            }
            BgraToNv12(_bgra, _opt.Width, _opt.Height, _nv12);
        }

        private static bool CreateDib(ref Dib d, int w, int h)
        {
            FreeDib(ref d);
            var bmi = new BITMAPINFOHEADER { biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(), biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };
            d.Dc = CreateCompatibleDC(IntPtr.Zero);
            if (d.Dc == IntPtr.Zero) return false;
            d.Bmp = CreateDIBSection(d.Dc, ref bmi, 0, out d.Bits, IntPtr.Zero, 0);
            if (d.Bmp == IntPtr.Zero || d.Bits == IntPtr.Zero)
            {
                FreeDib(ref d);
                return false;
            }
            d.Old = SelectObject(d.Dc, d.Bmp);
            d.W = w;
            d.H = h;
            return true;
        }

        private static void FreeDib(ref Dib d)
        {
            if (d.Dc != IntPtr.Zero && d.Old != IntPtr.Zero) SelectObject(d.Dc, d.Old);
            if (d.Bmp != IntPtr.Zero) DeleteObject(d.Bmp);
            if (d.Dc != IntPtr.Zero) DeleteDC(d.Dc);
            d = default;
        }

        private void FreeGdi()
        {
            lock (_frameLock)
            {
                if (_gdiFreed) return;
                _gdiFreed = true;
                FreeDib(ref _src);
                FreeDib(ref _dst);
            }
        }

        /// <summary>Thuần logic: co (srcW×srcH) vừa khít khung (dstW×dstH), giữ tỉ lệ, căn giữa.</summary>
        public static (int X, int Y, int W, int H) FitRect(int srcW, int srcH, int dstW, int dstH)
        {
            if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return (0, 0, 0, 0);
            double s = Math.Min((double)dstW / srcW, (double)dstH / srcH);
            int w = Math.Clamp((int)Math.Round(srcW * s), 1, dstW);
            int h = Math.Clamp((int)Math.Round(srcH * s), 1, dstH);
            return ((dstW - w) / 2, (dstH - h) / 2, w, h);
        }

        /// <summary>Thuần logic: 0x00RRGGBB ⇒ COLORREF GDI (0x00BBGGRR).</summary>
        public static uint ColorRef(uint rgb) => ((rgb & 0xFF) << 16) | (rgb & 0xFF00) | ((rgb >> 16) & 0xFF);

        /// <summary>Thuần logic: BGRA (stride w*4) ⇒ NV12 BT.709 dải hẹp (Y 16–235), sắc độ lấy trung bình 2×2. w, h chẵn.</summary>
        public static void BgraToNv12(byte[] bgra, int w, int h, byte[] nv12)
        {
            if (w <= 0 || h <= 0 || w % 2 != 0 || h % 2 != 0 || bgra.Length < w * h * 4 || nv12.Length < w * h * 3 / 2)
                throw new ArgumentException("Kích thước khung NV12 không hợp lệ");
            int uvBase = w * h;
            for (int y = 0; y < h; y += 2)
            {
                int r0 = y * w * 4, r1 = r0 + w * 4;
                int y0 = y * w, y1 = y0 + w;
                int uv = uvBase + (y / 2) * w;
                for (int x = 0; x < w; x += 2)
                {
                    int a = r0 + x * 4, b = a + 4, c = r1 + x * 4, d = c + 4;
                    nv12[y0 + x] = Luma(bgra, a);
                    nv12[y0 + x + 1] = Luma(bgra, b);
                    nv12[y1 + x] = Luma(bgra, c);
                    nv12[y1 + x + 1] = Luma(bgra, d);
                    int sb = bgra[a] + bgra[b] + bgra[c] + bgra[d];
                    int sg = bgra[a + 1] + bgra[b + 1] + bgra[c + 1] + bgra[d + 1];
                    int sr = bgra[a + 2] + bgra[b + 2] + bgra[c + 2] + bgra[d + 2];
                    nv12[uv + x] = (byte)(128 + ((-26 * sr - 87 * sg + 113 * sb + 512) >> 10));
                    nv12[uv + x + 1] = (byte)(128 + ((112 * sr - 102 * sg - 10 * sb + 512) >> 10));
                }
            }
        }

        private static byte Luma(byte[] p, int i) => (byte)(16 + ((47 * p[i + 2] + 157 * p[i + 1] + 16 * p[i] + 128) >> 8));

        public void Dispose()
        {
            Stop();
            if (_worker == null) FreeGdi(); // chưa từng chạy ⇒ tự dọn; đang chạy ⇒ luồng phát dọn khi thoát
        }
    }

    /// <summary>Bộ đệm vòng PCM: đầy thì bỏ phần cũ nhất (giữ độ trễ micro thấp). Dung lượng làm tròn về bội 4 byte (16 bit stereo).</summary>
    public sealed class PcmRing
    {
        private readonly byte[] _buf;
        private readonly object _lock = new();
        private int _start, _count;

        public PcmRing(int capacity) => _buf = new byte[Math.Max(4, capacity / 4 * 4)];

        public int Capacity => _buf.Length;

        public int Count
        {
            get { lock (_lock) return _count; }
        }

        public void Write(byte[] src, int len)
        {
            if (len <= 0) return;
            lock (_lock)
            {
                int off = 0;
                if (len >= _buf.Length)
                {
                    off = len - _buf.Length;
                    len = _buf.Length;
                    _start = 0;
                    _count = 0;
                }
                int overflow = _count + len - _buf.Length;
                if (overflow > 0)
                {
                    _start = (_start + overflow) % _buf.Length;
                    _count -= overflow;
                }
                int end = (_start + _count) % _buf.Length;
                int first = Math.Min(len, _buf.Length - end);
                Buffer.BlockCopy(src, off, _buf, end, first);
                Buffer.BlockCopy(src, off + first, _buf, 0, len - first);
                _count += len;
            }
        }

        public int Read(byte[] dst, int len)
        {
            lock (_lock)
            {
                int n = Math.Min(len, _count);
                int first = Math.Min(n, _buf.Length - _start);
                Buffer.BlockCopy(_buf, _start, dst, 0, first);
                Buffer.BlockCopy(_buf, 0, dst, first, n - first);
                _start = (_start + n) % _buf.Length;
                _count -= n;
                return n;
            }
        }

        public void Clear()
        {
            lock (_lock)
            {
                _start = 0;
                _count = 0;
            }
        }
    }

    /// <summary>Thu micro mặc định (waveIn, Windows tự chuyển sang 48 kHz stereo 16 bit) vào PcmRing.</summary>
    internal sealed class MicCapture : IDisposable
    {
        private const uint WAVE_MAPPER = 0xFFFFFFFF, CALLBACK_EVENT = 0x00050000, WHDR_DONE = 1;
        private const int Buffers = 8, ChunkMs = 20;

        [StructLayout(LayoutKind.Sequential)]
        private struct WAVEFORMATEX
        {
            public ushort wFormatTag, nChannels;
            public uint nSamplesPerSec, nAvgBytesPerSec;
            public ushort nBlockAlign, wBitsPerSample, cbSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WAVEHDR
        {
            public IntPtr lpData;
            public uint dwBufferLength, dwBytesRecorded;
            public IntPtr dwUser;
            public uint dwFlags, dwLoops;
            public IntPtr lpNext, reserved;
        }

        [DllImport("winmm.dll")] private static extern int waveInGetNumDevs();
        [DllImport("winmm.dll")] private static extern int waveInOpen(out IntPtr h, uint device, ref WAVEFORMATEX fmt, IntPtr callback, IntPtr instance, uint flags);
        [DllImport("winmm.dll")] private static extern int waveInPrepareHeader(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] private static extern int waveInUnprepareHeader(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] private static extern int waveInAddBuffer(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] private static extern int waveInStart(IntPtr h);
        [DllImport("winmm.dll")] private static extern int waveInReset(IntPtr h);
        [DllImport("winmm.dll")] private static extern int waveInClose(IntPtr h);

        private static readonly int HdrSize = Marshal.SizeOf<WAVEHDR>();
        private readonly PcmRing _ring;
        private readonly AutoResetEvent _event = new(false);
        private readonly IntPtr[] _hdrs = new IntPtr[Buffers];
        private IntPtr _h;
        private Thread? _pump;
        private volatile bool _stop;

        private MicCapture(PcmRing ring) => _ring = ring;

        /// <summary>Không có micro / bị chặn quyền ⇒ null (phát im lặng, ghi log một lần).</summary>
        public static MicCapture? TryStart(int rate, int channels, PcmRing ring, Action<string> log)
        {
            var mic = new MicCapture(ring);
            try
            {
                if (waveInGetNumDevs() > 0 && mic.Open(rate, channels)) return mic;
            }
            catch (Exception ex)
            {
                log($"[LiveStream] Micro lỗi: {ex.Message}");
            }
            mic.Dispose();
            log("[LiveStream] Không mở được micro — phát im lặng");
            return null;
        }

        private bool Open(int rate, int channels)
        {
            int block = channels * 2;
            var fmt = new WAVEFORMATEX
            {
                wFormatTag = 1,
                nChannels = (ushort)channels,
                nSamplesPerSec = (uint)rate,
                wBitsPerSample = 16,
                nBlockAlign = (ushort)block,
                nAvgBytesPerSec = (uint)(rate * block)
            };
            if (waveInOpen(out _h, WAVE_MAPPER, ref fmt, _event.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, CALLBACK_EVENT) != 0 || _h == IntPtr.Zero)
            {
                _h = IntPtr.Zero;
                return false;
            }
            int bytes = rate * block * ChunkMs / 1000;
            for (int i = 0; i < Buffers; i++)
            {
                var hdr = new WAVEHDR { lpData = Marshal.AllocHGlobal(bytes), dwBufferLength = (uint)bytes };
                _hdrs[i] = Marshal.AllocHGlobal(HdrSize);
                Marshal.StructureToPtr(hdr, _hdrs[i], false);
                waveInPrepareHeader(_h, _hdrs[i], HdrSize);
                waveInAddBuffer(_h, _hdrs[i], HdrSize);
            }
            if (waveInStart(_h) != 0) return false;
            _pump = new Thread(Pump) { IsBackground = true, Name = "MinNote-LiveStreamMic", Priority = ThreadPriority.AboveNormal };
            _pump.Start();
            return true;
        }

        private void Pump()
        {
            byte[] tmp = Array.Empty<byte>();
            while (!_stop)
            {
                _event.WaitOne(50);
                foreach (IntPtr p in _hdrs)
                {
                    if (_stop || p == IntPtr.Zero) break;
                    var hdr = Marshal.PtrToStructure<WAVEHDR>(p);
                    if ((hdr.dwFlags & WHDR_DONE) == 0) continue;
                    int n = (int)hdr.dwBytesRecorded / 4 * 4;
                    if (n > 0)
                    {
                        if (tmp.Length < n) tmp = new byte[n];
                        Marshal.Copy(hdr.lpData, tmp, 0, n);
                        _ring.Write(tmp, n);
                    }
                    waveInAddBuffer(_h, p, HdrSize);
                }
            }
        }

        public void Dispose()
        {
            _stop = true;
            _event.Set();
            _pump?.Join(1000);
            if (_h != IntPtr.Zero)
            {
                waveInReset(_h);
                foreach (IntPtr p in _hdrs.Where(p => p != IntPtr.Zero)) waveInUnprepareHeader(_h, p, HdrSize);
                waveInClose(_h);
                _h = IntPtr.Zero;
            }
            for (int i = 0; i < _hdrs.Length; i++)
            {
                if (_hdrs[i] == IntPtr.Zero) continue;
                Marshal.FreeHGlobal(Marshal.PtrToStructure<WAVEHDR>(_hdrs[i]).lpData);
                Marshal.FreeHGlobal(_hdrs[i]);
                _hdrs[i] = IntPtr.Zero;
            }
            _event.Dispose();
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
