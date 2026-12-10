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
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace MinNote.Views
{
    /// <summary>
    /// Nguồn hình cho cửa sổ "MinNote — Live" khi vùng viết bị cửa sổ khác đè (PowerPoint, Meet, Zalo, thông báo…)
    /// hoặc lọt ra ngoài màn hình: lúc đó chụp màn hình sẽ lộ cửa sổ bên ngoài, nên chụp thẳng từ cửa sổ MinNote
    /// bằng PrintWindow(PW_RENDERFULLCONTENT) — bắt được cả WebView2 dù app bị che kín.
    /// PrintWindow mất ~30 ms/lần ⇒ chạy ở luồng nền, mỗi lúc một lần, để nét viết trên app không bị giật.
    /// </summary>
    public sealed class LiveStageCapture : IDisposable
    {
        private const uint PW_RENDERFULLCONTENT = 0x00000002;
        private const uint GW_HWNDPREV = 3;
        private const uint GA_ROOT = 2;
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;
        private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        private const int DWMWA_CLOAKED = 14;
        private const int SM_XVIRTUALSCREEN = 76, SM_YVIRTUALSCREEN = 77, SM_CXVIRTUALSCREEN = 78, SM_CYVIRTUALSCREEN = 79;
        private const int MaxZWalk = 4096;  // số cửa sổ tối đa duyệt phía trên MinNote (thứ tự Z có thể đổi giữa chừng)
        private const int MaxSide = 16384;  // cạnh cửa sổ lớn hơn mức này coi như số đo hỏng

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X, Y; }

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

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFO { public BITMAPINFOHEADER bmiHeader; public uint bmiColors; }

        [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetWindowDisplayAffinity(IntPtr hWnd, out uint affinity);
        [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool PrintWindow(IntPtr hWnd, IntPtr hdc, uint flags);
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetCursorPos(out POINT p);
        [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(POINT p);
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int value, int size);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out RECT value, int size);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFO bmi, uint usage, out IntPtr bits, IntPtr section, uint offset);
        [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
        [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool DeleteObject(IntPtr obj);

        private readonly object _gate = new();
        private readonly Action<string> _log;
        private byte[]? _front;   // khung mới nhất đã chụp xong (BGRA, rộng × cao × 4)
        private byte[]? _back;    // luồng chụp ghi vào đây rồi đổi chỗ với _front
        private int _frontW, _frontH;
        private bool _fresh;
        private int _busy;        // 1 = đang có một lần chụp (hoặc đã Dispose)
        private volatile bool _disposed;
        private int _failLogged;

        // GDI riêng của luồng chụp — chỉ ai đang giữ _busy mới được dùng
        private IntPtr _dc, _bmp, _oldBmp, _bits;
        private int _bw, _bh;

        public LiveStageCapture(Action<string> log) => _log = log;

        /// <summary>Thuần logic: hình chữ nhật [l,r)×[t,b) có chạm vùng (x, y, w, h) không (chạm mép không tính).</summary>
        public static bool Overlaps(int l, int t, int r, int b, int x, int y, int w, int h) =>
            r > l && b > t && w > 0 && h > 0 && l < x + w && r > x && t < y + h && b > y;

        /// <summary>Thuần logic: vùng (x, y, w, h) có nằm trọn trong màn hình ảo (vl, vt, vw, vh) không.</summary>
        public static bool Inside(int x, int y, int w, int h, int vl, int vt, int vw, int vh) =>
            x >= vl && y >= vt && x + w <= vl + vw && y + h <= vt + vh;

        /// <summary>
        /// Thuần logic (một chiều): ảnh đích dài dstLen bắt đầu tại vị trí offset trong ảnh nguồn dài srcLen
        /// ⇒ chép Count điểm từ Src (nguồn) sang Dst (đích); phần đích nằm ngoài nguồn giữ nguyên.
        /// </summary>
        public static (int Dst, int Src, int Count) ClipSpan(int offset, int srcLen, int dstLen)
        {
            int src = Math.Max(0, offset);
            int end = Math.Min(srcLen, offset + dstLen);
            if (end <= src || srcLen <= 0 || dstLen <= 0) return (0, 0, 0);
            return (src - offset, src, end - src);
        }

        /// <summary>
        /// Vùng (x, y, w, h) px màn hình có bị cửa sổ khác đè lên MinNote không (cửa sổ hiện, không ẩn/thu nhỏ,
        /// không loại khỏi quay màn hình), hoặc lọt ra ngoài màn hình. true ⇒ chụp màn hình sẽ lộ thứ bên ngoài app.
        /// </summary>
        public static bool IsCovered(IntPtr owner, int x, int y, int w, int h)
        {
            if (owner == IntPtr.Zero) return false;
            if (!Inside(x, y, w, h, GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN),
                    GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN)))
                return true;
            IntPtr hw = owner;
            for (int i = 0; i < MaxZWalk; i++)
            {
                hw = GetWindow(hw, GW_HWNDPREV);
                if (hw == IntPtr.Zero) return false;
                if (!IsWindowVisible(hw) || IsIconic(hw) || IsCloaked(hw) || IsExcludedFromCapture(hw)) continue;
                if (!TryGetBounds(hw, out RECT r)) continue;
                if (Overlaps(r.Left, r.Top, r.Right, r.Bottom, x, y, w, h)) return true;
            }
            return true; // thứ tự Z bất thường ⇒ cứ lấy từ cửa sổ app cho chắc
        }

        /// <summary>Con trỏ chuột đang nằm trên MinNote (không phải cửa sổ khác đè lên) ⇒ mới vẽ con trỏ vào khung Live.</summary>
        public static bool CursorOverApp(IntPtr owner)
        {
            if (owner == IntPtr.Zero || !GetCursorPos(out POINT p)) return false;
            IntPtr under = WindowFromPoint(p);
            return under != IntPtr.Zero && GetAncestor(under, GA_ROOT) == owner;
        }

        private static bool IsCloaked(IntPtr hw) =>
            DwmGetWindowAttribute(hw, DWMWA_CLOAKED, out int cloaked, sizeof(int)) == 0 && cloaked != 0;

        // Cửa sổ WDA_EXCLUDEFROMCAPTURE (vd. bảng "Màn hình phụ") không lọt vào ảnh chụp màn hình ⇒ không tính là che
        private static bool IsExcludedFromCapture(IntPtr hw) =>
            GetWindowDisplayAffinity(hw, out uint aff) && aff == WDA_EXCLUDEFROMCAPTURE;

        private static bool TryGetBounds(IntPtr hw, out RECT r)
        {
            // Khung nhìn thấy thật (bỏ viền đổ bóng vô hình ~7 px của GetWindowRect)
            if (DwmGetWindowAttribute(hw, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf<RECT>()) == 0) return true;
            return GetWindowRect(hw, out r);
        }

        /// <summary>Chép khung mới nhất (đúng cỡ w×h, BGRA, stride w*4) vào dest. false ⇒ chưa có khung mới.</summary>
        public bool TryTakeFrame(int w, int h, IntPtr dest)
        {
            if (dest == IntPtr.Zero) return false;
            lock (_gate)
            {
                if (!_fresh || _front == null || _frontW != w || _frontH != h) return false;
                Marshal.Copy(_front, 0, dest, w * h * 4);
                _fresh = false;
                return true;
            }
        }

        /// <summary>Chụp nền một khung vùng (x, y, w, h) px màn hình từ cửa sổ owner; lần trước chưa xong thì bỏ qua.</summary>
        public void Request(IntPtr owner, int x, int y, int w, int h)
        {
            if (_disposed || owner == IntPtr.Zero || w < 1 || h < 1 || w > MaxSide || h > MaxSide) return;
            if (Interlocked.CompareExchange(ref _busy, 1, 0) != 0) return;
            Task.Run(() =>
            {
                try
                {
                    Grab(owner, x, y, w, h);
                }
                catch (Exception ex)
                {
                    LogOnce($"[LiveStage] Chụp từ cửa sổ app lỗi: {ex.Message}");
                }
                finally
                {
                    Volatile.Write(ref _busy, 0);
                    if (_disposed && Interlocked.CompareExchange(ref _busy, 1, 0) == 0) FreeDib();
                }
            });
        }

        private void Grab(IntPtr owner, int x, int y, int w, int h)
        {
            if (IsIconic(owner) || !GetWindowRect(owner, out RECT wr)) return;
            int ww = wr.Right - wr.Left, wh = wr.Bottom - wr.Top;
            if (ww < 1 || wh < 1 || ww > MaxSide || wh > MaxSide || !EnsureDib(ww, wh)) return;
            if (!PrintWindow(owner, _dc, PW_RENDERFULLCONTENT))
            {
                LogOnce("[LiveStage] PrintWindow thất bại — Live giữ khung sạch gần nhất");
                return;
            }
            int need = w * h * 4;
            if (_back == null || _back.Length != need) _back = new byte[need];
            var (dx, sx, cx) = ClipSpan(x - wr.Left, ww, w);
            var (dy, sy, cy) = ClipSpan(y - wr.Top, wh, h);
            if (cx < w || cy < h) Array.Fill(_back, (byte)0xFF); // phần vùng nằm ngoài cửa sổ app: trắng
            for (int row = 0; row < cy; row++)
            {
                long src = ((long)(sy + row) * ww + sx) * 4;
                Marshal.Copy(IntPtr.Add(_bits, (int)src), _back, ((dy + row) * w + dx) * 4, cx * 4);
            }
            lock (_gate)
            {
                (_front, _back) = (_back, _front);
                _frontW = w;
                _frontH = h;
                _fresh = true;
            }
        }

        private bool EnsureDib(int w, int h)
        {
            if (_bits != IntPtr.Zero && _bw == w && _bh == h) return true;
            FreeDib();
            _dc = CreateCompatibleDC(IntPtr.Zero);
            if (_dc == IntPtr.Zero) return false;
            var bmi = new BITMAPINFO
            {
                bmiHeader = new BITMAPINFOHEADER
                {
                    biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(),
                    biWidth = w,
                    biHeight = -h, // top-down: hàng 0 là mép trên cửa sổ
                    biPlanes = 1,
                    biBitCount = 32
                }
            };
            _bmp = CreateDIBSection(_dc, ref bmi, 0, out _bits, IntPtr.Zero, 0);
            if (_bmp == IntPtr.Zero || _bits == IntPtr.Zero)
            {
                FreeDib();
                return false;
            }
            _oldBmp = SelectObject(_dc, _bmp);
            _bw = w;
            _bh = h;
            return true;
        }

        private void FreeDib()
        {
            if (_dc != IntPtr.Zero && _oldBmp != IntPtr.Zero) SelectObject(_dc, _oldBmp);
            if (_bmp != IntPtr.Zero) DeleteObject(_bmp);
            if (_dc != IntPtr.Zero) DeleteDC(_dc);
            _dc = _bmp = _oldBmp = _bits = IntPtr.Zero;
            _bw = _bh = 0;
        }

        private void LogOnce(string msg)
        {
            if (Interlocked.Exchange(ref _failLogged, 1) == 0) _log(msg);
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            if (Interlocked.CompareExchange(ref _busy, 1, 0) == 0) FreeDib(); // đang chụp dở thì luồng chụp tự dọn
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
