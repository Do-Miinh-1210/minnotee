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
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Cửa sổ "MinNote — Live" (tỉ lệ 16:9 sạch, ẩn toàn bộ thanh công cụ &amp; menu):
    /// dùng trực tiếp để Chia sẻ cửa sổ lên Google Meet, Zoom, Microsoft Teams hoặc Window Capture vào OBS / TikTok Live Studio.
    /// Luồng chụp nền (<see cref="LiveFramePump"/>) lấy vùng viết đúng 30 hình/giây; cửa sổ chỉ vẽ lại WriteableBitmap (Bgr32) có sẵn con trỏ
    /// để Windows Graphics Capture (Meet/Zoom/OBS) luôn bắt hình mượt kể cả khi cửa sổ nằm phía sau MinNote trên máy 1 màn hình.
    /// </summary>
    public sealed class LiveStageController : IDisposable
    {
        private const int DefaultWidthDip = 1280;
        private const int DefaultHeightDip = 720;

        private readonly Window _owner;
        private readonly Func<FrameworkElement?> _getSurface;
        private readonly Action<string> _log;
        private readonly Action<string>? _notify;
        private readonly DispatcherTimer _timer;

        private readonly Action _showPreview;

        private Window? _win;
        private Image? _image;
        private WriteableBitmap? _wb;
        private LiveFramePump? _pump; // luồng chụp nền 30 hình/giây (luồng giao diện chỉ nhận ảnh xem trước)
        private LiveStreamSession? _streamer;
        private long _previewSeq;
        private int _previewPosted;

        private Rect? _areaCss;
        private bool _frozen;
        private uint _bgColor = 0xFFFFFFFF;
        private long _nextBgSampleMs;
        private bool _closingFromCode;
        private bool _disposed;

        public bool IsOpen => _win != null;
        public event Action<bool>? StateChanged;

        /// <summary>Buổi phát trực tiếp (Facebook / YouTube) đang nhận khung của cửa sổ Live; null = không phát.</summary>
        public LiveStreamSession? Streamer
        {
            get => _streamer;
            set
            {
                _streamer = value;
                if (_pump != null) _pump.Streamer = value;
            }
        }

        /// <summary>Cách đang chụp vùng viết: "dda" / "gdi" / "app" ("" khi cửa sổ Live đóng).</summary>
        public string CapturePath => _pump?.CapturePath ?? "";

        /// <summary>Số khung/giây luồng chụp đang giao cho luồng phát.</summary>
        public double CaptureFps => _pump?.CaptureFps ?? 0;

        /// <summary>Khung mới nhất của vùng viết (BGRA top-down) + màu trang, cho ảnh xem trước cảnh phát. Gọi được từ luồng nền.</summary>
        public bool TryCopyLatestFrame(ref byte[] buf, out int w, out int h, out uint bgRgb)
        {
            bgRgb = _bgColor & 0xFFFFFF;
            var pump = _pump;
            if (pump != null) return pump.TryCopyLatest(ref buf, out w, out h);
            (w, h) = (0, 0);
            return false;
        }

        public LiveStageController(Window owner, Func<FrameworkElement?> getSurface, Action<string> log, Action<string>? notify = null)
        {
            _owner = owner;
            _getSurface = getSurface;
            _log = log;
            _notify = notify;
            // Chỉ cập nhật toạ độ vùng viết cho luồng chụp (rẻ); việc chụp nằm hẳn ở luồng nền
            _timer = new DispatcherTimer(DispatcherPriority.Normal, owner.Dispatcher)
            {
                Interval = TimeSpan.FromMilliseconds(50)
            };
            _timer.Tick += (_, _) => UpdateSource();
            _showPreview = ShowPreview;
        }

        public void SetOpen(bool open)
        {
            if (_disposed) return;
            if (open) OpenWindow();
            else CloseWindow(notifyState: true);
        }

        public void SetArea(Rect? areaCss, bool frozen = false)
        {
            if (_disposed) return;
            _areaCss = areaCss is { Width: >= 1, Height: >= 1 } ? areaCss : null;
            _frozen = frozen;
            UpdateSource();
            if (_pump != null) _pump.Frozen = frozen;
        }

        public void Snapshot(bool freeze)
        {
            if (_disposed || _win == null || !freeze) return;
            // Luồng chụp đã có khung sạch của ≤ 33 ms trước (menu chưa kịp vẽ) ⇒ đóng băng ngay, giữ khung đó trên sóng
            _frozen = true;
            if (_pump != null) _pump.Frozen = true;
        }

        private void OpenWindow()
        {
            if (_win != null)
            {
                if (_win.WindowState == WindowState.Minimized) _win.WindowState = WindowState.Normal;
                StateChanged?.Invoke(true);
                return;
            }

            double wDip = Math.Min(DefaultWidthDip, Math.Max(640, SystemParameters.WorkArea.Width * 0.8));
            double hDip = Math.Round(wDip * 9.0 / 16.0);
            if (hDip > SystemParameters.WorkArea.Height * 0.85)
            {
                hDip = Math.Round(SystemParameters.WorkArea.Height * 0.85);
                wDip = Math.Round(hDip * 16.0 / 9.0);
            }

            var img = new Image
            {
                Stretch = Stretch.Uniform,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);

            var win = new Window
            {
                Title = "MinNote — Live",
                Icon = _owner.Icon,
                Width = wDip,
                Height = hDip,
                MinWidth = 480,
                MinHeight = 270,
                Background = Brushes.White,
                WindowStyle = WindowStyle.SingleBorderWindow,
                ResizeMode = ResizeMode.CanResize,
                ShowInTaskbar = true,
                ShowActivated = false,
                Topmost = false,
                Content = img
            };

            // Nếu có màn hình phụ thì đặt sẵn sang màn hình phụ; nếu chỉ có 1 màn hình thì đặt gọn giữa màn hình
            bool hasSecondMonitor = false;
            try
            {
                IntPtr ownerHwnd = new WindowInteropHelper(_owner).Handle;
                var monitors = DisplayTopologyService.GetMonitors();
                var other = ownerHwnd != IntPtr.Zero
                    ? DisplayTopologyService.PickProjectorMonitor(monitors, DisplayTopologyService.MonitorOf(ownerHwnd))
                    : null;
                if (other != null)
                {
                    hasSecondMonitor = true;
                    var ps = PresentationSource.FromVisual(_owner);
                    double dpiX = ps?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
                    double dpiY = ps?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
                    win.WindowStartupLocation = WindowStartupLocation.Manual;
                    win.Left = other.Left / dpiX + Math.Max(0, (other.Width / dpiX - wDip) / 2.0);
                    win.Top = other.Top / dpiY + Math.Max(0, (other.Height / dpiY - hDip) / 2.0);
                }
                else
                {
                    win.WindowStartupLocation = WindowStartupLocation.CenterScreen;
                }
            }
            catch
            {
                win.WindowStartupLocation = WindowStartupLocation.CenterScreen;
            }

            win.Closed += (_, _) =>
            {
                if (_closingFromCode) return;
                StopPump();
                _win = null;
                _image = null;
                _log("[LiveStage] Người dùng đã đóng cửa sổ MinNote — Live");
                StateChanged?.Invoke(false);
            };

            _win = win;
            _image = img;
            _bgColor = 0xFFFFFFFF;
            _nextBgSampleMs = 0;

            win.Show();
            _pump = new LiveFramePump(_log, () =>
            {
                // Luồng chụp có khung mới ⇒ gửi một lượt vẽ lên cửa sổ Live (gộp lượt nếu giao diện chưa kịp vẽ)
                if (Interlocked.Exchange(ref _previewPosted, 1) == 0) _owner.Dispatcher.BeginInvoke(DispatcherPriority.Render, _showPreview);
            })
            {
                Streamer = _streamer,
                Frozen = _frozen
            };
            UpdateSource();
            _timer.Start();

            // Trên máy 1 màn hình: đưa MinNote chính lên trước để thầy viết luôn, giữ cửa sổ Live mở phía sau (không thu nhỏ)
            if (!hasSecondMonitor)
            {
                _owner.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () =>
                {
                    if (_disposed || _win == null) return;
                    try { _owner.Activate(); } catch { }
                });
            }

            _log($"[LiveStage] Đã mở cửa sổ MinNote — Live ({(int)wDip}x{(int)hDip})");
            _notify?.Invoke("Đã mở cửa sổ \"MinNote — Live\". Trên Google Meet / Zoom / OBS, hãy chọn Chia sẻ cửa sổ → MinNote — Live (không thu nhỏ cửa sổ này).");
            StateChanged?.Invoke(true);
        }

        private void UpdateSource()
        {
            if (_disposed || _pump == null) return;
            IntPtr ownerHwnd = new WindowInteropHelper(_owner).Handle;
            _pump.SetSource(ownerHwnd != IntPtr.Zero && TryGetScreenSourceRect(out int sx, out int sy, out int sw, out int sh)
                ? new LiveFramePump.Source(ownerHwnd, sx, sy, sw, sh)
                : default);
        }

        // Luồng giao diện: chỉ chép khung mới nhất vào WriteableBitmap (~1 ms), không chụp gì
        private void ShowPreview()
        {
            Volatile.Write(ref _previewPosted, 0);
            if (_disposed || _pump == null || _image == null) return;
            _pump.UsePreview(ref _previewSeq, (buf, w, h) =>
            {
                if (_wb == null || _wb.PixelWidth != w || _wb.PixelHeight != h)
                {
                    _wb = new WriteableBitmap(w, h, 96, 96, PixelFormats.Bgr32, null);
                    _image.Source = _wb;
                }
                _wb.WritePixels(new Int32Rect(0, 0, w, h), buf, w * 4, 0);
                if (Environment.TickCount64 < _nextBgSampleMs) return;
                _nextBgSampleMs = Environment.TickCount64 + 4000;
                SyncEdgeBackground(buf, w, h);
            });
        }

        private bool TryGetScreenSourceRect(out int sx, out int sy, out int sw, out int sh)
        {
            sx = sy = sw = sh = 0;
            var surface = _getSurface();
            if (surface == null || !surface.IsVisible || PresentationSource.FromVisual(surface) == null) return false;
            try
            {
                Rect area = _areaCss ?? new Rect(0, 0, Math.Max(64, surface.ActualWidth), Math.Max(64, surface.ActualHeight));
                if (area.Width < 32 || area.Height < 32) return false;
                Point tl = surface.PointToScreen(new Point(area.Left, area.Top));
                Point br = surface.PointToScreen(new Point(area.Right, area.Bottom));
                sx = (int)Math.Round(tl.X);
                sy = (int)Math.Round(tl.Y);
                sw = Math.Max(0, ((int)Math.Round(br.X - tl.X) / 2) * 2);
                sh = Math.Max(0, ((int)Math.Round(br.Y - tl.Y) / 2) * 2);
                return sw >= 32 && sh >= 32;
            }
            catch
            {
                return false;
            }
        }

        private void SyncEdgeBackground(byte[] buf, int w, int h)
        {
            if (_win == null || w < 10 || h < 10) return;
            try
            {
                // Lấy mẫu 1 pixel sạch ở mép trên-trái (BGR32) để tô viền letterbox đồng màu trang giấy
                int o = (3 * w + 3) * 4;
                uint rgb = (uint)(buf[o] | buf[o + 1] << 8 | buf[o + 2] << 16);
                if (rgb == _bgColor) return;
                _bgColor = rgb;
                if (_pump != null) _pump.Background = rgb;
                byte b = (byte)(rgb & 0xFF);
                byte g = (byte)((rgb >> 8) & 0xFF);
                byte r = (byte)((rgb >> 16) & 0xFF);
                var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
                brush.Freeze();
                _win.Background = brush;
            }
            catch { }
        }

        private void StopPump()
        {
            _timer.Stop();
            _pump?.Dispose();
            _pump = null;
            _wb = null;
            _previewSeq = 0;
        }

        private void CloseWindow(bool notifyState)
        {
            StopPump();
            _frozen = false;
            if (_win != null)
            {
                _closingFromCode = true;
                try { _win.Close(); } catch { }
                finally { _closingFromCode = false; }
                _win = null;
                _image = null;
                _log("[LiveStage] Đã đóng cửa sổ MinNote — Live");
                if (notifyState) StateChanged?.Invoke(false);
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            CloseWindow(notifyState: false);
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
