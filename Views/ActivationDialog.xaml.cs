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
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Wpf.Ui.Controls;
using MinNote.Services;

namespace MinNote.Views;

public partial class ActivationDialog : FluentWindow
{
    private readonly SupabaseLicenseService _licenseService;
    private readonly string _machineId;
    public string MachineIdText => TxtMachineId.Text;

    public ActivationDialog()
    {
        InitializeComponent();

        _licenseService = SupabaseLicenseService.Instance;
        _machineId = HardwareInfoService.GetMachineId();

        TxtMachineId.Text = _machineId;
        TxtHardwareDisplay.Text = HardwareInfoService.GetMachineDisplay();

        Loaded += ActivationDialog_Loaded;
    }

    private void ActivationDialog_Loaded(object sender, RoutedEventArgs e)
    {
        var current = _licenseService.GetCurrentLicense();
        UpdateLicenseDisplay(current);
        UpdateVietQrImage();
        if (CardAdminGiftExport != null)
        {
            CardAdminGiftExport.Visibility = _licenseService.IsCurrentMachineAdmin ? Visibility.Visible : Visibility.Collapsed;
        }
    }

    private void UpdateLicenseDisplay(LicenseInfo info)
    {
        TxtBadgeStatus.Text = info.BadgeText;

        try
        {
            var brush = new SolidColorBrush((Color)ColorConverter.ConvertFromString(info.BadgeColor));
            BadgeLicenseStatus.Background = new SolidColorBrush(Color.FromArgb(30, brush.Color.R, brush.Color.G, brush.Color.B));
            TxtBadgeStatus.Foreground = brush;
        }
        catch
        {
            BadgeLicenseStatus.Background = new SolidColorBrush(Color.FromArgb(30, 107, 114, 128));
            TxtBadgeStatus.Foreground = new SolidColorBrush(Color.FromRgb(107, 114, 128));
        }

        string owner = string.IsNullOrWhiteSpace(info.Name) ? "Chưa kích hoạt" : info.Name;
        string expiry = string.IsNullOrWhiteSpace(info.Expiry) ? "Chưa xác định" : info.Expiry;
        string tier = info.DisplayTier;

        if (info.IsLocalTrial)
        {
            string kind = info.IsGiftTrial && !string.IsNullOrWhiteSpace(info.TrialGiftLabel)
                ? info.TrialGiftLabel
                : "Dùng thử 1 ngày (máy mới cài đặt)";
            TxtLicenseDetail.Text = info.IsActive
                ? $"{kind} • Còn lại: {info.FormatTrialRemaining()} • {expiry}"
                : $"Đã hết hạn {kind} ({expiry}) • Nhập khóa tặng từ Admin hoặc gửi Mã máy để kích hoạt bản quyền chính thức";
        }
        else
        {
            TxtLicenseDetail.Text = $"Chủ sở hữu: {owner} • Gói: {tier} • Hạn dùng: {expiry}";
        }
    }

    private async void UpdateVietQrImage()
    {
        try
        {
            string amount = "299000";
            string packageCode = "MINNOTE";
            if (CmbPricingPackage?.SelectedItem is ComboBoxItem item && item.Tag is string tagStr)
            {
                var parts = tagStr.Split('|');
                if (parts.Length >= 3)
                {
                    packageCode = parts[0].ToUpperInvariant();
                    amount = parts[2];
                }
            }

            var bmp = await SupabaseLicenseService.GetVietQrBitmapAsync(_machineId, packageCode, amount);
            if (bmp != null)
            {
                ImgVietQr.Source = bmp;
            }
        }
        catch { }
    }

    private void CmbPricingPackage_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (IsLoaded) UpdateVietQrImage();
    }

    private async void BtnRefreshStatus_Click(object sender, RoutedEventArgs e)
    {
        BtnRefreshStatus.IsEnabled = false;
        TxtBadgeStatus.Text = "ĐANG ĐỒNG BỘ...";

        try
        {
            var updated = await _licenseService.CheckLicenseAsync(forceOnline: true);
            UpdateLicenseDisplay(updated);

            if (updated.IsActive && !updated.IsLocalTrial)
            {
                ShowNotify("Đồng bộ bản quyền thành công! MinNote đã được kích hoạt.", InfoBarSeverity.Success);
            }
            else if (updated.IsLocalTrial && updated.IsActive)
            {
                ShowNotify($"Máy đang dùng thử miễn phí 1 ngày (còn {updated.FormatTrialRemaining()}). Gửi Mã máy cho Admin khi cần kích hoạt bản quyền chính thức.", InfoBarSeverity.Informational);
            }
            else if (updated.IsLocalTrial)
            {
                ShowNotify($"Đã hết hạn dùng thử 1 ngày ({updated.Expiry}). Vui lòng gửi Mã máy cho Admin để kích hoạt bản quyền.", InfoBarSeverity.Warning);
            }
            else
            {
                ShowNotify("Máy chủ báo: Chưa kích hoạt giấy phép cho Mã máy này. Vui lòng liên hệ Admin.", InfoBarSeverity.Warning);
            }
        }
        catch (Exception ex)
        {
            ShowNotify($"Lỗi kết nối máy chủ bản quyền: {ex.Message}", InfoBarSeverity.Error);
        }
        finally
        {
            BtnRefreshStatus.IsEnabled = true;
        }
    }

    private void BtnCopyMid_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(_machineId);
            ShowNotify($"Đã sao chép Mã máy: {_machineId} vào khay nhớ tạm!", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            ShowNotify($"Lỗi sao chép: {ex.Message}", InfoBarSeverity.Error);
        }
    }

    private void BtnContactZalo_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(_machineId);
            Process.Start(new ProcessStartInfo
            {
                FileName = "https://zalo.me/0339998261",
                UseShellExecute = true
            });
            ShowNotify($"Đã mở Zalo và tự động sao chép Mã máy {_machineId} để bạn gửi cho Admin!", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            ShowNotify($"Lỗi: {ex.Message}", InfoBarSeverity.Error);
        }
    }

    private void BtnRedeemGiftKey_Click(object sender, RoutedEventArgs e)
    {
        string raw = TxtGiftTrialKey?.Text ?? string.Empty;
        var (ok, message, updated) = _licenseService.RedeemGiftTrialKey(raw);
        UpdateLicenseDisplay(updated);
        ShowNotify(message, ok ? InfoBarSeverity.Success : InfoBarSeverity.Warning);
        if (ok && TxtGiftTrialKey != null)
        {
            TxtGiftTrialKey.Text = string.Empty;
        }
    }

    private void BtnExportAdminGiftKey_Click(object sender, RoutedEventArgs e)
    {
        int hours = 168;
        if (CmbAdminGiftDuration?.SelectedItem is ComboBoxItem durItem &&
            durItem.Tag is string durTag &&
            int.TryParse(durTag, out int parsedHours))
        {
            hours = parsedHours;
        }

        int redeemWindowDays = 30;
        if (CmbAdminGiftRedeemWindow?.SelectedItem is ComboBoxItem winItem &&
            winItem.Tag is string winTag &&
            int.TryParse(winTag, out int parsedWin))
        {
            redeemWindowDays = parsedWin;
        }

        string targetMid = (TxtAdminGiftTargetMid?.Text ?? string.Empty).Trim();
        string label = (TxtAdminGiftLabel?.Text ?? string.Empty).Trim();

        if (!GiftTrialKeyService.TryExportFromAdminKey(hours, targetMid, redeemWindowDays, label, out string token, out var payload, out string err) || payload == null)
        {
            ShowNotify(err, InfoBarSeverity.Error);
            return;
        }

        if (TxtAdminExportedKey != null)
        {
            TxtAdminExportedKey.Text = token;
        }

        try { Clipboard.SetText(token); } catch { }
        string scopeText = payload.MachineId == "*" ? "mọi máy (1 lần/máy)" : $"riêng Mã máy {payload.MachineId}";
        ShowNotify($"Đã xuất & sao chép khóa {payload.CodeId} ({payload.Label}, áp dụng cho {scopeText})!", InfoBarSeverity.Success);
    }

    private void BtnCopyExportedGiftKey_Click(object sender, RoutedEventArgs e)
    {
        string token = TxtAdminExportedKey?.Text ?? string.Empty;
        if (string.IsNullOrWhiteSpace(token))
        {
            ShowNotify("Hãy bấm \"Xuất khóa tặng & Sao chép\" trước.", InfoBarSeverity.Informational);
            return;
        }
        try
        {
            Clipboard.SetText(token);
            ShowNotify("Đã sao chép khóa tặng dùng thử vào khay nhớ tạm!", InfoBarSeverity.Success);
        }
        catch (Exception ex)
        {
            ShowNotify($"Lỗi sao chép: {ex.Message}", InfoBarSeverity.Error);
        }
    }

    private void ShowNotify(string message, InfoBarSeverity severity)
    {
        InfoActivation.Message = message;
        InfoActivation.Severity = severity;
        InfoActivation.IsOpen = true;
    }

    private void BtnClose_Click(object sender, RoutedEventArgs e) => Close();
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
