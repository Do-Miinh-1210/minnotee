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
using System.Runtime.InteropServices;
using System.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Luồng chụp riêng của cửa sổ Live: đúng 30 hình/giây bằng đồng hồ phân giải cao (đồng hồ giao diện cũ chỉ ~21 hình, lúc nhanh lúc chậm),
    /// chụp bằng Desktop Duplication (BitBlt nếu không được; PrintWindow khi vùng viết bị cửa sổ khác đè) — luồng giao diện không còn phải chụp.
    /// Mỗi nhịp: khung mới ⇒ PushFrame + ảnh xem trước; màn hình không đổi ⇒ RepeatFrame (luồng phát giữ đều nhịp, không chép gì).
    /// Cảnh có webcam / logo / chữ / màn hình chờ ⇒ ảnh cho cửa sổ Live là khung ghép 1280×720 (<see cref="LiveWindowMixer"/>), như luồng phát.
    /// </summary>
    internal sealed class LiveFramePump : IDisposable
    {
        public const int Fps = 30;
        private const uint SRCCOPY = 0x00CC0020;
        private const int CURSOR_SHOWING = 0x00000001;
        private const uint DI_NORMAL = 0x0003;
        private const uint HighResolutionTimer = 0x2, TimerAllAccess = 0x1F0003;

        /// <summary>Vùng viết trên màn hình (điểm ảnh thật) do luồng giao diện cập nhật; W = 0 ⇒ chưa có / app thu nhỏ.</summary>
        public readonly record struct Source(IntPtr Owner, int X, int Y, int W, int H);

        private readonly Action<string> _log;
        private readonly Action _onPreview;
        private readonly Thread _thread;
        private readonly object _srcLock = new(), _shareLock = new();
        private Source _src;
        private volatile bool _stop, _frozen, _force = true;
        private volatile LiveStreamSession? _streamer;
        private volatile LiveScene? _scene;
        private volatile LiveWebcam? _camera;
        private volatile string _path = "";
        private volatile bool _mixing;
        private double _fps;

        private byte[] _share = Array.Empty<byte>();
        private int _shareW, _shareH;
        private uint _shareBg = 0xFFFFFF;
        private long _shareSeq;

        // Chỉ luồng chụp dùng
        private IntPtr _screenDc, _memDc, _hBitmap, _oldObj, _bits, _timer;
        private int _bufW, _bufH;
        private bool _hasFrame;
        private Source _last;
        private (IntPtr Cursor, int X, int Y, bool Shown) _lastCursor;
        private LiveDesktopDuplicator? _dda;
        private LiveStageCapture? _appGrab;
        private bool _loggedError;
        private uint _boardBg = 0xFFFFFF;
        private long _nextBgMs;
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private LiveWindowMixer? _mixer;
        private byte[] _camBuf = Array.Empty<byte>();
        private int _camW, _camH;
        private long _camSeq;
        private LiveWebcam? _camOfBuf;

        public LiveFramePump(Action<string> log, Action onPreview)
        {
            _log = log;
            _onPreview = onPreview;
            _thread = new Thread(Run) { IsBackground = true, Name = "MinNote-LiveCapture", Priority = ThreadPriority.AboveNormal };
            _thread.Start();
        }

        public LiveStreamSession? Streamer
        {
            get => _streamer;
            set
            {
                _streamer = value;
                _force = true; // buổi phát mới cần ngay một khung đầy đủ, kể cả khi màn hình đứng yên
            }
        }

        /// <summary>Màu trang (RGB, lấy mẫu mép trên-trái vùng viết mỗi 4 giây) để tô viền cùng màu khi co khung.</summary>
        public uint Background => _boardBg;

        /// <summary>Cửa sổ Live đang hiện khung ghép cảnh (false = hình bảng thẳng).</summary>
        public bool ShowsScene => _mixing;

        /// <summary>Cảnh cho cửa sổ Live (null = chỉ hình bảng) + webcam đang chạy. Gọi từ luồng giao diện.</summary>
        public void SetScene(LiveScene? scene, LiveWebcam? camera)
        {
            _camera = camera;
            _scene = scene;
        }

        /// <summary>Webcam bật / tắt (cảnh giữ nguyên).</summary>
        public LiveWebcam? Camera
        {
            get => _camera;
            set => _camera = value;
        }

        /// <summary>Đóng băng: giữ khung cuối (menu / hộp thoại của app không lọt lên sóng).</summary>
        public bool Frozen
        {
            get => _frozen;
            set
            {
                if (_frozen && !value) _force = true;
                _frozen = value;
            }
        }

        /// <summary>"dda" (Desktop Duplication) / "gdi" (BitBlt) / "app" (chụp từ cửa sổ app khi bị đè); "" = chưa chụp.</summary>
        public string CapturePath => _path;

        /// <summary>Số khung giao cho luồng phát mỗi giây (mới + lặp), đo trong ~1 giây gần nhất.</summary>
        public double CaptureFps => Volatile.Read(ref _fps);

        public void SetSource(Source s)
        {
            lock (_srcLock) _src = s;
        }

        /// <summary>Dùng ảnh cửa sổ Live mới nhất (BGRA, rộng, cao, màu viền) nếu mới hơn seq (giữ khoá trong lúc use chạy ⇒ không bị xé hình).</summary>
        public bool UsePreview(ref long seq, Action<byte[], int, int, uint> use)
        {
            lock (_shareLock)
            {
                if (_shareSeq == seq || _shareW == 0) return false;
                use(_share, _shareW, _shareH, _shareBg);
                seq = _shareSeq;
                return true;
            }
        }

        public void Dispose()
        {
            _stop = true;
            if (Thread.CurrentThread != _thread) _thread.Join(2000);
        }

        private void Run()
        {
            _timer = CreateWaitableTimerExW(IntPtr.Zero, null, HighResolutionTimer, TimerAllAccess); // Windows 10 1803+; không có ⇒ Sleep(1) + quay
            _dda = new LiveDesktopDuplicator(_log);
            long freq = Stopwatch.Frequency, start = Stopwatch.GetTimestamp(), k = 0;
            long statStart = start, statCount = 0;
            try
            {
                while (!_stop)
                {
                    long target = start + (k + 1) * freq / Fps;
                    SleepUntil(target);
                    k++;
                    long now = Stopwatch.GetTimestamp();
                    if (now - target > 2 * freq / Fps) k = (now - start) * Fps / freq; // máy bận ⇒ bỏ nhịp, không dồn khung
                    if (_stop) break;
                    try
                    {
                        if (Tick()) statCount++;
                    }
                    catch (Exception ex) when (ex is not OutOfMemoryException)
                    {
                        if (!_loggedError) _log($"[LiveCapture] Lỗi chụp khung: {ex.Message}");
                        _loggedError = true;
                    }
                    now = Stopwatch.GetTimestamp();
                    if (now - statStart >= freq)
                    {
                        Volatile.Write(ref _fps, statCount * (double)freq / (now - statStart));
                        (statStart, statCount) = (now, 0);
                    }
                }
            }
            finally
            {
                _dda.Dispose();
                _appGrab?.Dispose();
                FreeBuffers();
                if (_timer != IntPtr.Zero) CloseHandle(_timer);
            }
        }

        // true ⇒ đã giao một khung (mới hoặc lặp) cho luồng phát
        private bool Tick()
        {
            bool delivered = Capture(out bool fresh);
            Publish(fresh);
            return delivered;
        }

        private bool Capture(out bool fresh)
        {
            fresh = false;
            Source s;
            lock (_srcLock) s = _src;
            var streamer = _streamer;
            if (s.Owner == IntPtr.Zero || s.W < 32 || s.H < 32 || IsIconic(s.Owner) || (_frozen && _hasFrame) || !EnsureBuffers(s.W, s.H))
                return Repeat(streamer);

            bool force = _force || s != _last || !_hasFrame;
            _force = false;
            if (LiveStageCapture.IsCovered(s.Owner, s.X, s.Y, s.W, s.H))
            {
                // Cửa sổ khác (PowerPoint, Meet, chính cửa sổ Live…) đè lên vùng viết ⇒ lấy hình từ cửa sổ MinNote (luồng nền riêng)
                _appGrab ??= new LiveStageCapture(_log);
                fresh = _appGrab.TryTakeFrame(s.W, s.H, _bits);
                _appGrab.Request(s.Owner, s.X, s.Y, s.W, s.H);
                SetPath("app");
            }
            else
            {
                var cur = ReadCursor(LiveStageCapture.CursorOverApp(s.Owner));
                if (cur != _lastCursor || _path != "dda") force = true; // con trỏ do ta tự vẽ ⇒ nhúc nhích là phải chép lại
                var r = _dda!.Capture(s.X, s.Y, s.W, s.H, _bits, force);
                if (r == LiveDesktopDuplicator.Result.Ok || r == LiveDesktopDuplicator.Result.Unchanged)
                {
                    fresh = r == LiveDesktopDuplicator.Result.Ok;
                    SetPath("dda");
                }
                else
                {
                    fresh = BitBltScreen(s);
                    SetPath("gdi");
                }
                if (fresh && cur.Shown) DrawIconEx(_memDc, cur.X - s.X, cur.Y - s.Y, cur.Cursor, 0, 0, 0, IntPtr.Zero, DI_NORMAL);
                if (fresh) GdiFlush(); // GDI gom lệnh theo lô ⇒ phải xả trước khi đọc thẳng bộ nhớ DIB
                _lastCursor = cur;
            }
            _last = s;
            if (!fresh) return Repeat(streamer);

            _hasFrame = true;
            SampleBackground();
            streamer?.PushFrame(_bits, s.W, s.H, _boardBg);
            return true;
        }

        // Ảnh cho cửa sổ Live: hình bảng thẳng, hoặc khung ghép (webcam chạy cả khi bảng đứng yên / đóng băng)
        private void Publish(bool fresh)
        {
            var scene = _scene;
            var mix = LiveMix.Raw;
            if ((scene != null && LiveWindowMixer.NeedsComposite(scene)) || _mixing) // Chỉ bảng trơn: khỏi tạo bộ ghép
            {
                var cam = scene != null && LiveLayoutMath.UsesCam(scene.Settings.Layout) ? _camera : null;
                bool camFresh = false;
                if (!ReferenceEquals(cam, _camOfBuf))
                {
                    (_camOfBuf, _camW, _camH, _camSeq) = (cam, 0, 0, 0);
                    camFresh = true;
                }
                if (cam != null && cam.TryCopyLatest(ref _camBuf, out int cw, out int ch, ref _camSeq))
                {
                    (_camW, _camH) = (cw, ch);
                    camFresh = true;
                }
                _mixer ??= new LiveWindowMixer();
                mix = _mixer.Mix(scene, _hasFrame ? Bits() : default, _bufW, _bufH, _boardBg, fresh,
                    _camW > 0 ? _camBuf : null, _camW, _camH, camFresh, _clock.ElapsedMilliseconds);
            }
            if (mix == LiveMix.Unchanged) return;
            bool wasMixing = _mixing;
            _mixing = mix == LiveMix.Updated;
            if (_mixing) Share(_mixer!.Output, LiveWindowMixer.Width, LiveWindowMixer.Height, _mixer.OutputBackground);
            else if (_hasFrame && (fresh || wasMixing)) ShareBits(); // về hình bảng thẳng ngay, kể cả khi màn hình đứng yên
            else return;
            _onPreview();
        }

        private unsafe ReadOnlySpan<byte> Bits() => new((void*)_bits, _bufW * _bufH * 4);

        private void Share(byte[] src, int w, int h, uint bg)
        {
            int bytes = w * h * 4;
            lock (_shareLock)
            {
                if (_share.Length < bytes) _share = new byte[bytes];
                Buffer.BlockCopy(src, 0, _share, 0, bytes);
                (_shareW, _shareH, _shareBg) = (w, h, bg);
                _shareSeq++;
            }
        }

        private void ShareBits()
        {
            int bytes = _bufW * _bufH * 4;
            lock (_shareLock)
            {
                if (_share.Length < bytes) _share = new byte[bytes];
                Marshal.Copy(_bits, _share, 0, bytes);
                (_shareW, _shareH, _shareBg) = (_bufW, _bufH, _boardBg);
                _shareSeq++;
            }
        }

        // 1 điểm ảnh sạch ở mép trên-trái (thường là màu giấy) ⇒ viền letterbox / chỗ trống cùng màu trang
        private void SampleBackground()
        {
            long now = Environment.TickCount64;
            if (now < _nextBgMs || _bufW < 10 || _bufH < 10) return;
            _nextBgMs = now + 4000;
            _boardBg = (uint)Marshal.ReadInt32(_bits, (3 * _bufW + 3) * 4) & 0xFFFFFF;
        }

        private bool Repeat(LiveStreamSession? streamer)
        {
            if (!_hasFrame) return false;
            streamer?.RepeatFrame();
            return true;
        }

        private void SetPath(string p)
        {
            if (_path == p) return;
            _log($"[LiveCapture] Chụp vùng viết bằng {p switch { "dda" => "Desktop Duplication", "gdi" => "BitBlt", _ => "cửa sổ app (đang bị cửa sổ khác đè)" }}");
            _path = p;
        }

        private bool BitBltScreen(Source s)
        {
            if (BitBlt(_memDc, 0, 0, s.W, s.H, _screenDc, s.X, s.Y, SRCCOPY)) return true;
            ReleaseDC(IntPtr.Zero, _screenDc);
            _screenDc = GetDC(IntPtr.Zero); // màn hình đổi cấu hình ⇒ DC cũ hỏng
            return _screenDc != IntPtr.Zero && BitBlt(_memDc, 0, 0, s.W, s.H, _screenDc, s.X, s.Y, SRCCOPY);
        }

        // Toạ độ góc trái-trên của hình con trỏ (đã trừ điểm nóng) + có hiện trên MinNote không
        private static (IntPtr Cursor, int X, int Y, bool Shown) ReadCursor(bool overApp)
        {
            var ci = new CURSORINFO { cbSize = Marshal.SizeOf<CURSORINFO>() };
            if (!overApp || !GetCursorInfo(ref ci) || (ci.flags & CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero) return (IntPtr.Zero, 0, 0, false);
            int x = ci.ptScreenPos.X, y = ci.ptScreenPos.Y;
            if (GetIconInfo(ci.hCursor, out ICONINFO ii))
            {
                x -= ii.xHotspot;
                y -= ii.yHotspot;
                if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
                if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
            }
            return (ci.hCursor, x, y, true);
        }

        private void SleepUntil(long target)
        {
            long freq = Stopwatch.Frequency;
            long remain = target - Stopwatch.GetTimestamp();
            if (remain <= 0) return;
            if (_timer != IntPtr.Zero)
            {
                long due = -Math.Max(1, remain * 10_000_000 / freq); // âm = tương đối, đơn vị 100 ns
                if (SetWaitableTimer(_timer, in due, 0, IntPtr.Zero, IntPtr.Zero, false))
                {
                    WaitForSingleObject(_timer, 1000);
                    return;
                }
            }
            while (target - Stopwatch.GetTimestamp() > freq * 2 / 1000) Thread.Sleep(1);
            while (Stopwatch.GetTimestamp() < target) Thread.SpinWait(50);
        }

        private bool EnsureBuffers(int w, int h)
        {
            if (_bufW == w && _bufH == h && _bits != IntPtr.Zero) return true;
            FreeBuffers();
            _hasFrame = false;
            _screenDc = GetDC(IntPtr.Zero);
            if (_screenDc == IntPtr.Zero) return false;
            _memDc = CreateCompatibleDC(_screenDc);
            var bmi = new BITMAPINFO
            {
                bmiHeader = new BITMAPINFOHEADER
                {
                    biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(),
                    biWidth = w,
                    biHeight = -h, // top-down: khớp BGRA của luồng phát + ảnh xem trước
                    biPlanes = 1,
                    biBitCount = 32
                }
            };
            _hBitmap = _memDc == IntPtr.Zero ? IntPtr.Zero : CreateDIBSection(_memDc, ref bmi, 0, out _bits, IntPtr.Zero, 0);
            if (_hBitmap == IntPtr.Zero || _bits == IntPtr.Zero)
            {
                FreeBuffers();
                return false;
            }
            _oldObj = SelectObject(_memDc, _hBitmap);
            (_bufW, _bufH) = (w, h);
            return true;
        }

        private void FreeBuffers()
        {
            if (_memDc != IntPtr.Zero && _oldObj != IntPtr.Zero) SelectObject(_memDc, _oldObj);
            if (_hBitmap != IntPtr.Zero) DeleteObject(_hBitmap);
            if (_memDc != IntPtr.Zero) DeleteDC(_memDc);
            if (_screenDc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, _screenDc);
            _oldObj = _hBitmap = _memDc = _screenDc = _bits = IntPtr.Zero;
            (_bufW, _bufH) = (0, 0);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X, Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ICONINFO
        {
            [MarshalAs(UnmanagedType.Bool)] public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFOHEADER
        {
            public uint biSize;
            public int biWidth;
            public int biHeight;
            public ushort biPlanes;
            public ushort biBitCount;
            public uint biCompression;
            public uint biSizeImage;
            public int biXPelsPerMeter;
            public int biYPelsPerMeter;
            public uint biClrUsed;
            public uint biClrImportant;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFO
        {
            public BITMAPINFOHEADER bmiHeader;
            public uint bmiColors;
        }

        [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDc);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetCursorInfo(ref CURSORINFO pci);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, uint istepIfAniCur, IntPtr hbrFlickerFreeDraw, uint diFlags);

        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFO pbmi, uint iUsage, out IntPtr ppvBits, IntPtr hSection, uint dwOffset);
        [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BitBlt(IntPtr hdcDest, int xDest, int yDest, int w, int h, IntPtr hdcSrc, int xSrc, int ySrc, uint rop);

        [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GdiFlush();
        [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool DeleteObject(IntPtr ho);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateWaitableTimerExW(IntPtr attrs, string? name, uint flags, uint access);

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWaitableTimer(IntPtr timer, in long dueTime, int period, IntPtr completion, IntPtr arg, [MarshalAs(UnmanagedType.Bool)] bool resume);

        [DllImport("kernel32.dll")] private static extern uint WaitForSingleObject(IntPtr h, uint ms);
        [DllImport("kernel32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool CloseHandle(IntPtr h);
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
