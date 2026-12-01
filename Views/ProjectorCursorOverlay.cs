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
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace MinNote.Views
{
    /// <summary>
    /// Con trỏ chuột trên màn hình chiếu: DWM thumbnail không chép con trỏ, nên vẽ lại đúng hình con trỏ hệ thống
    /// đang dùng (bút, mũi tên, chữ I…) bằng một cửa sổ trong suốt, xuyên chuột, nằm trên màn hình chiếu.
    /// </summary>
    public sealed class ProjectorCursorOverlay : IDisposable
    {
        private const int CURSOR_SHOWING = 0x1;
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TRANSPARENT = 0x00000020;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const uint SWP_NOZORDER = 0x0004;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_SHOWWINDOW = 0x0040;
        private const uint SWP_HIDEWINDOW = 0x0080;
        private const double MinCursorScale = 0.75;
        private const int WM_DPICHANGED = 0x02E0;

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X, Y; }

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

        [DllImport("user32.dll")]
        private static extern bool GetCursorInfo(ref CURSORINFO info);

        [DllImport("user32.dll")]
        private static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO info);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr obj);

        [DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        private readonly Window _win;
        private readonly Image _img;
        private readonly IntPtr _hwnd;
        private IntPtr _lastCursor;
        private int _hotX, _hotY, _bmpW, _bmpH;
        private bool _visible = true;
        private (int X, int Y, int W, int H) _lastPos;

        public ProjectorCursorOverlay(Window projector)
        {
            _img = new Image { Stretch = Stretch.Fill, IsHitTestVisible = false };
            RenderOptions.SetBitmapScalingMode(_img, BitmapScalingMode.HighQuality);
            _win = new Window
            {
                Style = null,
                Title = "MinNote — Con trỏ trình chiếu",
                WindowStyle = WindowStyle.None,
                AllowsTransparency = true,
                Background = Brushes.Transparent,
                ShowInTaskbar = false,
                ShowActivated = false,
                Topmost = true,
                ResizeMode = ResizeMode.NoResize,
                IsHitTestVisible = false,
                Owner = projector,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Width = 1,
                Height = 1,
                Left = projector.Left,
                Top = projector.Top,
                Content = _img
            };
            _win.SourceInitialized += (_, _) =>
            {
                IntPtr h = new WindowInteropHelper(_win).Handle;
                SetWindowLong(h, GWL_EXSTYLE, GetWindowLong(h, GWL_EXSTYLE) | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
                // Sang TV khác DPI: không để WPF tự co giãn, vị trí/cỡ do Track() đặt bằng px vật lý
                HwndSource.FromHwnd(h)?.AddHook((IntPtr _, int msg, IntPtr _, IntPtr _, ref bool handled) =>
                {
                    if (msg == WM_DPICHANGED) handled = true;
                    return IntPtr.Zero;
                });
            };
            _win.Show();
            _hwnd = new WindowInteropHelper(_win).Handle;
            Hide();
        }

        /// <summary>
        /// Đặt con trỏ lên màn hình chiếu. src = vùng viết trên màn hình máy, dest = vùng chiếu trên TV (px vật lý, toạ độ màn hình).
        /// </summary>
        public void Track((int X, int Y, int W, int H) src, (int X, int Y, int W, int H) dest)
        {
            var ci = new CURSORINFO { cbSize = Marshal.SizeOf<CURSORINFO>() };
            if (src.W <= 0 || dest.W <= 0 || !GetCursorInfo(ref ci) || (ci.flags & CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero)
            {
                Hide();
                return;
            }
            int cx = ci.ptScreenPos.X, cy = ci.ptScreenPos.Y;
            if (cx < src.X || cy < src.Y || cx >= src.X + src.W || cy >= src.Y + src.H)
            {
                Hide();
                return;
            }
            if (ci.hCursor != _lastCursor && !LoadCursorImage(ci.hCursor))
            {
                Hide();
                return;
            }

            double scale = (double)dest.W / src.W;
            var pos = MapCursor(cx, cy, src, dest, scale, Math.Max(scale, MinCursorScale), _hotX, _hotY, _bmpW, _bmpH);
            if (_visible && pos == _lastPos) return;
            SetWindowPos(_hwnd, IntPtr.Zero, pos.X, pos.Y, pos.W, pos.H, SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            _lastPos = pos;
            _visible = true;
        }

        /// <summary>Thuần logic: vị trí/kích thước cửa sổ con trỏ trên TV, giữ đúng điểm nóng (hotspot) của con trỏ.</summary>
        public static (int X, int Y, int W, int H) MapCursor(int cx, int cy,
            (int X, int Y, int W, int H) src, (int X, int Y, int W, int H) dest,
            double scale, double cursorScale, int hotX, int hotY, int bmpW, int bmpH)
        {
            double tx = dest.X + (cx - src.X) * scale;
            double ty = dest.Y + (cy - src.Y) * scale;
            return ((int)Math.Round(tx - hotX * cursorScale), (int)Math.Round(ty - hotY * cursorScale),
                Math.Max(1, (int)Math.Round(bmpW * cursorScale)), Math.Max(1, (int)Math.Round(bmpH * cursorScale)));
        }

        private bool LoadCursorImage(IntPtr hCursor)
        {
            if (!GetIconInfo(hCursor, out ICONINFO ii)) return false;
            if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
            if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
            try
            {
                var bmp = Imaging.CreateBitmapSourceFromHIcon(hCursor, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                bmp.Freeze();
                _img.Source = bmp;
                _hotX = ii.xHotspot;
                _hotY = ii.yHotspot;
                _bmpW = bmp.PixelWidth;
                _bmpH = bmp.PixelHeight;
                _lastCursor = hCursor;
                return true;
            }
            catch (Exception ex) when (ex is ArgumentException or ExternalException)
            {
                return false;
            }
        }

        public void Hide()
        {
            if (!_visible) return;
            SetWindowPos(_hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW);
            _visible = false;
        }

        public void Dispose()
        {
            try { _win.Close(); }
            catch (InvalidOperationException) { /* đã đóng cùng màn hình chiếu */ }
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
