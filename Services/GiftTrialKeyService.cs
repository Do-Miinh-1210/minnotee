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
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MinNote.Services;

public sealed class GiftTrialPayload
{
    [JsonPropertyName("v")]
    public int Version { get; set; } = 1;

    [JsonPropertyName("kind")]
    public string Kind { get; set; } = "gift_trial";

    [JsonPropertyName("id")]
    public string CodeId { get; set; } = string.Empty;

    [JsonPropertyName("mid")]
    public string MachineId { get; set; } = "*";

    [JsonPropertyName("hours")]
    public int Hours { get; set; } = 24;

    [JsonPropertyName("redeem_before")]
    public string RedeemBeforeUtc { get; set; } = string.Empty;

    [JsonPropertyName("issued_at")]
    public string IssuedAtUtc { get; set; } = string.Empty;

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("features")]
    public List<string> Features { get; set; } = new();

    [JsonPropertyName("kb")]
    public Dictionary<string, string>? KeyBundle { get; set; }
}

/// <summary>
/// Chỉ xác thực (verify-only) Khóa tặng dùng thử (MNTRIAL-...) bằng khóa công khai ECDSA P-256 nhúng sẵn.
/// Phần ký & xuất khóa nằm tách biệt hoàn toàn trong ứng dụng quản trị Admin_MatrixExamAI.
/// </summary>
public static class GiftTrialKeyService
{
    public const string TokenPrefix = "MNTRIAL-";
    public const int MinHours = 1;
    public const int MaxHours = 365 * 24;

    public static string NormalizeToken(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var sb = new StringBuilder(raw.Length);
        foreach (char c in raw)
        {
            if (!char.IsWhiteSpace(c)) sb.Append(c);
        }
        return sb.ToString();
    }

    public static bool TryVerifyToken(
        string? rawToken,
        string currentMachineId,
        DateTime effectiveNowUtc,
        bool checkRedeemDeadline,
        out GiftTrialPayload? payload,
        out string normalizedToken,
        out string error)
    {
        payload = null;
        error = string.Empty;
        normalizedToken = NormalizeToken(rawToken);

        if (string.IsNullOrEmpty(normalizedToken))
        {
            error = "Vui lòng nhập khóa tặng dùng thử (bắt đầu bằng MNTRIAL-...).";
            return false;
        }

        if (!normalizedToken.StartsWith(TokenPrefix, StringComparison.OrdinalIgnoreCase))
        {
            error = "Định dạng khóa không hợp lệ. Khóa tặng dùng thử từ Admin phải bắt đầu bằng \"MNTRIAL-\".";
            return false;
        }

        string body = normalizedToken[TokenPrefix.Length..];
        int dot = body.IndexOf('.');
        if (dot <= 0 || dot >= body.Length - 1 || body.IndexOf('.', dot + 1) >= 0)
        {
            error = "Khóa tặng dùng thử bị thiếu hoặc sai cấu trúc chữ ký.";
            return false;
        }

        string payloadB64Url = body[..dot];
        string sigB64Url = body[(dot + 1)..];

        if (!TryFromBase64Url(payloadB64Url, out byte[] payloadBytes) || !TryFromBase64Url(sigB64Url, out byte[] sigBytes))
        {
            error = "Khóa tặng dùng thử chứa ký tự mã hóa không hợp lệ.";
            return false;
        }

        string payloadStdB64 = Convert.ToBase64String(payloadBytes);
        string sigStdB64 = Convert.ToBase64String(sigBytes);
        if (!LicenseRpcClient.TryVerify(payloadStdB64, sigStdB64, out string payloadJson))
        {
            error = "Chữ ký số Admin không hợp lệ hoặc khóa đã bị chỉnh sửa.";
            return false;
        }

        GiftTrialPayload? parsed;
        try
        {
            parsed = JsonSerializer.Deserialize<GiftTrialPayload>(payloadJson);
        }
        catch (JsonException)
        {
            error = "Nội dung khóa tặng dùng thử bị lỗi định dạng.";
            return false;
        }

        if (parsed == null || parsed.Version != 1 || !string.Equals(parsed.Kind, "gift_trial", StringComparison.OrdinalIgnoreCase))
        {
            error = "Loại khóa không được hỗ trợ cho MinNote.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(parsed.CodeId) || parsed.CodeId.Length > 64)
        {
            error = "Khóa thiếu mã định danh hợp lệ.";
            return false;
        }

        if (parsed.Hours < MinHours || parsed.Hours > MaxHours)
        {
            error = "Thời lượng dùng thử trong khóa không hợp lệ.";
            return false;
        }

        string targetMid = (parsed.MachineId ?? "*").Trim();
        if (!string.IsNullOrEmpty(targetMid) && targetMid != "*" &&
            !string.Equals(targetMid, currentMachineId, StringComparison.OrdinalIgnoreCase))
        {
            error = $"Khóa này chỉ cấp riêng cho Mã máy {targetMid}, không dùng được cho máy này ({currentMachineId}).";
            return false;
        }

        if (checkRedeemDeadline && !string.IsNullOrWhiteSpace(parsed.RedeemBeforeUtc))
        {
            if (!DateTime.TryParse(
                    parsed.RedeemBeforeUtc.Trim(),
                    CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
                    out DateTime deadlineUtc))
            {
                error = "Hạn chót kích hoạt trong khóa không hợp lệ.";
                return false;
            }
            DateTime nowUtc = effectiveNowUtc.Kind == DateTimeKind.Utc ? effectiveNowUtc : effectiveNowUtc.ToUniversalTime();
            if (nowUtc > deadlineUtc)
            {
                error = $"Khóa tặng dùng thử này đã quá hạn kích hoạt ({deadlineUtc.ToLocalTime():HH:mm dd/MM/yyyy}).";
                return false;
            }
        }

        if (parsed.Features == null || parsed.Features.Count == 0)
        {
            parsed.Features = new List<string>(LocalTrialService.TrialFeatures);
        }

        normalizedToken = TokenPrefix + payloadB64Url + "." + sigB64Url;
        payload = parsed;
        return true;
    }

    public static bool TryFromBase64Url(string input, out byte[] bytes)
    {
        bytes = Array.Empty<byte>();
        if (string.IsNullOrWhiteSpace(input)) return false;
        try
        {
            string s = input.Replace('-', '+').Replace('_', '/');
            int pad = (4 - (s.Length % 4)) % 4;
            if (pad > 0) s += new string('=', pad);
            bytes = Convert.FromBase64String(s);
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
