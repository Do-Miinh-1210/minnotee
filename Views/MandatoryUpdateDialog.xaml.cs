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
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    public delegate Task<bool> MandatoryUpdateInstallHandler(
        Action<string> reportStatus,
        Action<double?> reportProgressPercent,
        Action<string> reportError,
        Action notifyReadyToShutdown);

    public partial class MandatoryUpdateDialog : Window
    {
        private const int GWL_STYLE = -16;
        private const int WS_SYSMENU = 0x00080000;
        private const int WM_CLOSE = 0x0010;
        private const int WM_SYSCOMMAND = 0x0112;
        private const int SC_CLOSE = 0xF060;

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        private readonly MandatoryUpdateInstallHandler _installHandler;
        private readonly int _autoStartDelaySeconds;
        private DispatcherTimer? _autoStartTimer;
        private int _countdownRemaining;
        private HwndSource? _hwndSource;
        private bool _allowClose;
        private bool _isUpdating;

        public bool IsCloseAllowed => _allowClose;
        public bool IsUpdating => _isUpdating;

        public MandatoryUpdateDialog(
            UpdateInfo update,
            string currentVersion,
            MandatoryUpdateInstallHandler installHandler,
            int autoStartDelaySeconds = 3)
        {
            InitializeComponent();
            _installHandler = installHandler ?? throw new ArgumentNullException(nameof(installHandler));
            _autoStartDelaySeconds = autoStartDelaySeconds;

            double maxWinHeight = Math.Max(420, Math.Min(640, SystemParameters.WorkArea.Height - 72));
            MaxHeight = maxWinHeight;
            NotesScrollViewer.MaxHeight = Math.Max(120, maxWinHeight - 360);

            string cleanNotes = FormatReleaseNotes(update.ReleaseNotes);
            string sizeLabel = update.FileSize > 0
                ? $" • {update.FileSize / (1024.0 * 1024.0):F1} MB"
                : "";

            TxtNewVersionBadge.Text = $"v{update.Version}";
            TxtVersionSubtitle.Text = $"Phiên bản hiện tại: v{currentVersion} → v{update.Version}{sizeLabel}";
            TxtReleaseNotes.Text = string.IsNullOrWhiteSpace(cleanNotes)
                ? "Bản cập nhật mới đã sẵn sàng để tải xuống và cài đặt tự động."
                : cleanNotes;

            if (_autoStartDelaySeconds > 0)
            {
                _countdownRemaining = _autoStartDelaySeconds;
                TxtNoticeText.Text = $"Phiên bản MinNote đã cũ. Ứng dụng sẽ tự động tải và cài đặt sau {_countdownRemaining} giây…";
                BtnUpdateNow.Content = $"Cập nhật ngay ({_countdownRemaining}s)";
            }
            else if (_autoStartDelaySeconds == 0)
            {
                TxtNoticeText.Text = "Phiên bản MinNote đã cũ. Đang tự động tải và cài đặt bản mới nhất…";
                BtnUpdateNow.Content = "Đang cập nhật…";
            }
            else
            {
                TxtNoticeText.Text = "Phiên bản MinNote bạn đang sử dụng đã cũ. Vui lòng cập nhật lên phiên bản mới nhất để tiếp tục sử dụng ứng dụng.";
                BtnUpdateNow.Content = "Cập nhật ngay";
            }

            Loaded += (_, _) =>
            {
                try { BtnUpdateNow.Focus(); } catch { }
                BeginAutoStartIfConfigured();
            };
        }

        private void BeginAutoStartIfConfigured()
        {
            if (_isUpdating || _allowClose || _autoStartDelaySeconds < 0) return;

            if (_autoStartDelaySeconds == 0)
            {
                _ = StartUpdateAsync();
                return;
            }

            StopAutoStartTimer();
            _countdownRemaining = _autoStartDelaySeconds;
            _autoStartTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            _autoStartTimer.Tick += (_, _) =>
            {
                if (_isUpdating || _allowClose)
                {
                    StopAutoStartTimer();
                    return;
                }

                _countdownRemaining--;
                if (_countdownRemaining > 0)
                {
                    TxtNoticeText.Text = $"Phiên bản MinNote đã cũ. Ứng dụng sẽ tự động tải và cài đặt sau {_countdownRemaining} giây…";
                    BtnUpdateNow.Content = $"Cập nhật ngay ({_countdownRemaining}s)";
                }
                else
                {
                    StopAutoStartTimer();
                    _ = StartUpdateAsync();
                }
            };
            _autoStartTimer.Start();
        }

        private void StopAutoStartTimer()
        {
            if (_autoStartTimer != null)
            {
                try { _autoStartTimer.Stop(); } catch { }
                _autoStartTimer = null;
            }
        }

        public static string FormatReleaseNotes(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "";
            string s = raw.Replace("\r\n", "\n");
            s = Regex.Replace(s, @"<!--[\s\S]*?-->", "");
            s = Regex.Replace(s, @"^\s*#{1,6}\s*", "", RegexOptions.Multiline);
            s = s.Replace("**", "").Replace("`", "");
            s = Regex.Replace(s, @"(?<!\*)\*([^\*\n]+)\*(?!\*)", "$1");
            s = Regex.Replace(s, @"\n{3,}", "\n\n");
            return s.Trim();
        }

        /// <summary>Chỉ cho phép đóng hộp thoại khi trình cài đặt đã khởi chạy thành công hoặc Windows tắt máy.</summary>
        public void AllowCloseForShutdown()
        {
            if (Dispatcher.CheckAccess())
            {
                _allowClose = true;
            }
            else
            {
                try { Dispatcher.Invoke(() => _allowClose = true); } catch { }
            }
        }

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero)
                {
                    int style = GetWindowLong(hwnd, GWL_STYLE);
                    SetWindowLong(hwnd, GWL_STYLE, style & ~WS_SYSMENU);
                }

                _hwndSource = PresentationSource.FromVisual(this) as HwndSource;
                _hwndSource?.AddHook(WndProc);
            }
            catch { }
        }

        protected override void OnClosing(CancelEventArgs e)
        {
            if (!_allowClose)
            {
                e.Cancel = true;
                return;
            }
            base.OnClosing(e);
        }

        protected override void OnClosed(EventArgs e)
        {
            StopAutoStartTimer();
            if (_hwndSource != null)
            {
                try { _hwndSource.RemoveHook(WndProc); } catch { }
                _hwndSource = null;
            }
            base.OnClosed(e);
        }

        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (!_allowClose)
            {
                if (msg == WM_CLOSE)
                {
                    handled = true;
                    return IntPtr.Zero;
                }
                if (msg == WM_SYSCOMMAND && ((wParam.ToInt64() & 0xFFF0) == SC_CLOSE))
                {
                    handled = true;
                    return IntPtr.Zero;
                }
            }
            return IntPtr.Zero;
        }

        private void Header_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
        {
            if (e.ButtonState == MouseButtonState.Pressed)
            {
                try { DragMove(); } catch { }
            }
        }

        private void Window_PreviewKeyDown(object sender, KeyEventArgs e)
        {
            // Chặn hoàn toàn Esc, Alt+F4, Alt+Space, Ctrl+W, Ctrl+F4 để không thể tắt hộp thoại cập nhật bắt buộc
            if (e.Key == Key.Escape)
            {
                e.Handled = true;
                return;
            }
            if (e.Key == Key.System && (e.SystemKey == Key.F4 || e.SystemKey == Key.Space))
            {
                e.Handled = true;
                return;
            }
            if ((Keyboard.Modifiers & ModifierKeys.Control) == ModifierKeys.Control &&
                (e.Key == Key.W || e.Key == Key.F4))
            {
                e.Handled = true;
                return;
            }
            if (_isUpdating && (e.Key == Key.Enter || e.Key == Key.Space))
            {
                e.Handled = true;
            }
        }

        private void UpdateProgressUi(string? statusText, double? percent)
        {
            void Apply()
            {
                PanelProgress.Visibility = Visibility.Visible;
                if (statusText != null)
                {
                    TxtProgressStatus.Text = statusText;
                }
                if (percent.HasValue)
                {
                    double clamped = Math.Clamp(percent.Value, 0.0, 100.0);
                    PbDownload.IsIndeterminate = false;
                    PbDownload.Value = clamped;
                    TxtProgressPct.Text = $"{clamped:F0}%";
                }
                else
                {
                    PbDownload.IsIndeterminate = true;
                    TxtProgressPct.Text = "…";
                }
            }

            if (Dispatcher.CheckAccess()) Apply();
            else try { Dispatcher.BeginInvoke(Apply); } catch { }
        }

        private void BtnUpdateNow_Click(object sender, RoutedEventArgs e)
        {
            _ = StartUpdateAsync();
        }

        private async Task StartUpdateAsync()
        {
            if (_isUpdating) return;
            StopAutoStartTimer();
            _isUpdating = true;

            TxtNoticeText.Text = "Đang tự động sao lưu, tải và cài đặt MinNote phiên bản mới nhất…";
            PanelError.Visibility = Visibility.Collapsed;
            TxtErrorMessage.Text = string.Empty;
            BtnUpdateNow.IsEnabled = false;
            BtnUpdateNow.Content = "Đang cập nhật…";
            UpdateProgressUi("Đang sao lưu dữ liệu bảng viết…", null);

            string? errorMessage = null;
            bool succeeded = false;

            try
            {
                succeeded = await _installHandler(
                    status => UpdateProgressUi(status, null),
                    pct => UpdateProgressUi(
                        pct.HasValue ? "Đang tải bản cập nhật…" : null,
                        pct),
                    err =>
                    {
                        if (!string.IsNullOrWhiteSpace(err))
                        {
                            errorMessage = err;
                        }
                    },
                    AllowCloseForShutdown);
            }
            catch (Exception ex)
            {
                errorMessage = $"Lỗi khi cập nhật: {ex.Message}";
                succeeded = false;
            }

            if (succeeded)
            {
                UpdateProgressUi("Đang khởi chạy trình cài đặt MinNote…", 100.0);
                _allowClose = true;
                return;
            }

            // Nếu thất bại (rớt mạng, lỗi SHA-256 hoặc người dùng bấm Hủy UAC): GIỮ NGUYÊN hộp thoại để thử lại
            _allowClose = false;
            _isUpdating = false;
            PanelProgress.Visibility = Visibility.Collapsed;
            PbDownload.IsIndeterminate = false;
            PbDownload.Value = 0;

            TxtNoticeText.Text = "Cập nhật bắt buộc chưa hoàn tất. Vui lòng kiểm tra kết nối mạng hoặc cấp quyền cài đặt (UAC) rồi bấm Thử cập nhật lại.";
            TxtErrorMessage.Text = string.IsNullOrWhiteSpace(errorMessage)
                ? "Cập nhật chưa hoàn tất. Vui lòng kiểm tra kết nối mạng hoặc cấp quyền cài đặt (UAC) và thử lại."
                : errorMessage;
            PanelError.Visibility = Visibility.Visible;

            BtnUpdateNow.IsEnabled = true;
            BtnUpdateNow.Content = "Thử cập nhật lại";
            try { BtnUpdateNow.Focus(); } catch { }
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
