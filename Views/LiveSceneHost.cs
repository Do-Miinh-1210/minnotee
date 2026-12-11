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
using System.IO;
using System.Threading.Tasks;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Cảnh dùng chung của cửa sổ Live và luồng phát Facebook / YouTube: cài đặt (tự lưu) + webcam.
    /// Webcam chỉ bật khi cửa sổ Live đang mở và bố cục cần webcam (đèn webcam tắt khi không dùng). Chỉ chạy trên luồng giao diện.
    /// </summary>
    internal sealed class LiveSceneHost : IDisposable
    {
        private readonly Action<string> _log;
        private readonly Dispatcher _ui;
        private readonly DispatcherTimer _saveTimer;
        private LiveWebcam? _cam;
        private bool _camWanted, _camStarting, _disposed;

        public LiveSceneHost(Action<string> log, Dispatcher ui)
        {
            _log = log;
            _ui = ui;
            Settings = LiveSceneSettings.Load(LiveSceneSettings.DefaultPath);
            _saveTimer = new DispatcherTimer(DispatcherPriority.Background, ui) { Interval = TimeSpan.FromMilliseconds(800) };
            _saveTimer.Tick += (_, _) => Flush();
        }

        public LiveSceneSettings Settings { get; private set; }

        /// <summary>Webcam đang chạy (null = tắt / chưa mở được).</summary>
        public LiveWebcam? Camera => _cam;

        /// <summary>Dòng trạng thái webcam cho bảng Cảnh ("" = không dùng webcam).</summary>
        public string CamStatus { get; private set; } = "";

        public bool CamFailed { get; private set; }

        /// <summary>Cài đặt cảnh đổi (từ bảng Cảnh trong hộp thoại phát, bảng Cảnh Live hoặc menu chuột phải của cửa sổ Live).</summary>
        public event Action? Changed;

        /// <summary>Webcam bật / tắt / đổi trạng thái.</summary>
        public event Action? CameraChanged;

        /// <summary>Cửa sổ Live đang mở ⇒ được bật webcam khi bố cục cần.</summary>
        public bool CameraWanted
        {
            get => _camWanted;
            set
            {
                if (_camWanted == value) return;
                _camWanted = value;
                UpdateCamera();
            }
        }

        /// <summary>Dựng cảnh (chữ, logo vẽ sẵn) đúng cỡ khung của nơi nhận.</summary>
        public LiveScene Build(int w, int h) => LiveSceneRenderer.Build(Settings, w, h);

        public void Apply(LiveSceneSettings next)
        {
            if (_disposed) return;
            next = next.Normalize();
            if (next == Settings) return;
            if (next.Layout != Settings.Layout) _log($"[LiveScene] Bố cục: {Settings.Layout} → {next.Layout}");
            Settings = next;
            _saveTimer.Stop();
            _saveTimer.Start();
            Changed?.Invoke();
            UpdateCamera();
        }

        /// <summary>Lưu ngay nếu còn thay đổi chưa ghi.</summary>
        public void Flush()
        {
            bool pending = _saveTimer.IsEnabled;
            _saveTimer.Stop();
            if (!pending) return;
            try { LiveSceneSettings.Save(LiveSceneSettings.DefaultPath, Settings); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                _log($"[LiveScene] Không lưu được cài đặt cảnh: {ex.Message}");
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            Flush();
            _disposed = true;
            StopCamera();
        }

        private void UpdateCamera()
        {
            if (_disposed) return;
            if (!(_camWanted && LiveLayoutMath.UsesCam(Settings.Layout)))
            {
                StopCamera();
                SetStatus("", false);
                return;
            }
            string dev = Settings.CamDevice;
            if (_camStarting || (_cam != null && (dev.Length == 0 || _cam.Name == dev))) return;
            StopCamera();
            _camStarting = true;
            SetStatus("Đang mở webcam…", false);
            Task.Run(() => LiveWebcam.Start(dev, _log)).ContinueWith(t => _ui.BeginInvoke(() =>
            {
                _camStarting = false;
                LiveWebcam? cam = t.Status == TaskStatus.RanToCompletion ? t.Result : null;
                if (_disposed || !_camWanted || !LiveLayoutMath.UsesCam(Settings.Layout))
                {
                    if (cam != null) Task.Run(cam.Dispose);
                    return;
                }
                _cam = cam;
                SetStatus(cam == null ? "Không mở được webcam (chưa cắm, hoặc Zoom / Meet đang dùng)." : "Webcam: " + cam.Name, cam == null);
                if (cam != null && dev != Settings.CamDevice) UpdateCamera(); // người dùng đổi máy quay trong lúc đang mở
            }), TaskScheduler.Default);
        }

        private void StopCamera()
        {
            var c = _cam;
            if (c == null) return;
            _cam = null;
            CameraChanged?.Invoke(); // nơi nhận bỏ tham chiếu trước khi webcam đóng
            Task.Run(c.Dispose);
        }

        private void SetStatus(string text, bool failed)
        {
            CamStatus = text;
            CamFailed = failed;
            CameraChanged?.Invoke();
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
