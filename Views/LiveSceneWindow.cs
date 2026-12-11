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

namespace MinNote.Views
{
    /// <summary>
    /// Bảng "Cảnh Live" mở từ menu chuột phải của cửa sổ Live: cùng bảng Cảnh như hộp thoại phát (webcam, logo, chữ, màn hình chờ)
    /// cho thầy cô dạy qua Google Meet / Zoom / OBS. Là cửa sổ con của cửa sổ Live (đóng Live ⇒ đóng theo), loại khỏi ảnh chụp.
    /// </summary>
    internal static class LiveSceneWindow
    {
        public const string Title = "MinNote — Cảnh Live";
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint affinity);

        public static Window Create(Window liveWindow, LiveStageController live, Action<string> log)
        {
            var panel = new LiveScenePanel(live, liveWindow.Dispatcher);
            // Hai cột (xem trước + bố cục + webcam + logo | chữ trên sóng) ⇒ vừa màn hình laptop 150% không phải cuộn
            var content = new Grid { Margin = new Thickness(16, 0, 0, 0) };
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(320) });
            content.Children.Add(panel.View);
            panel.TextView.Margin = new Thickness(4, 44, 20, 18);
            Grid.SetColumn(panel.TextView, 1);
            content.Children.Add(panel.TextView);
            var win = new Window
            {
                Style = null, // bỏ style Window ngầm định của WPF-UI (ép kích thước tối thiểu)
                MinWidth = 0,
                MinHeight = 0,
                Title = LiveSceneWindow.Title,
                Owner = liveWindow,
                Icon = liveWindow.Icon,
                SizeToContent = SizeToContent.WidthAndHeight,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Background = Frozen(0x0F, 0x17, 0x2A),
                BorderBrush = Frozen(0x33, 0x41, 0x55),
                Foreground = Frozen(0xF1, 0xF5, 0xF9),
                FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI"),
                Content = new ScrollViewer
                {
                    Content = content,
                    VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                    MaxHeight = Math.Max(420, SystemParameters.WorkArea.Height - 90)
                }
            };
            win.SourceInitialized += (_, _) =>
            {
                // Bảng có thể nằm đè vùng viết (máy 1 màn hình): không lọt lên sóng, Live vẫn chụp nhanh bằng Desktop Duplication
                if (!SetWindowDisplayAffinity(new WindowInteropHelper(win).Handle, WDA_EXCLUDEFROMCAPTURE))
                    log($"[LiveScene] SetWindowDisplayAffinity lỗi {Marshal.GetLastWin32Error()}");
            };
            win.Closed += (_, _) => panel.Dispose();
            return win;
        }

        private static Brush Frozen(byte r, byte g, byte b)
        {
            var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
            brush.Freeze();
            return brush;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
