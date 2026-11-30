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
using System.IO;
using System.Linq;
using System.Security.Cryptography;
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
}

/// <summary>
/// Quản lý Khóa tặng dùng thử (MNTRIAL-...) được ký số ECDSA P-256 bởi khóa bí mật Admin.
/// - Cùng một định dạng dùng chung 100% giữa Windows (C# ECDsa) và Mobile (WebCrypto SubtleCrypto).
/// - Không thể làm giả nếu không có tệp khóa bí mật ~/.matrixexamai/license_signing_key.pem.
/// </summary>
public static class GiftTrialKeyService
{
    public const string TokenPrefix = "MNTRIAL-";
    public const int MinHours = 1;
    public const int MaxHours = 365 * 24;

    private static readonly JsonSerializerOptions CompactJsonOptions = new()
    {
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static string GetAdminPrivateKeyPath() =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".matrixexamai", "license_signing_key.pem");

    public static bool HasVerifiedAdminSigningKey()
    {
        try
        {
            string pemPath = GetAdminPrivateKeyPath();
            if (!File.Exists(pemPath)) return false;
            using var priv = ECDsa.Create();
            priv.ImportFromPem(File.ReadAllText(pemPath));
            byte[] challenge = RandomNumberGenerator.GetBytes(32);
            byte[] sig = priv.SignData(challenge, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
            return LicenseRpcClient.TryVerify(Convert.ToBase64String(challenge), Convert.ToBase64String(sig), out _);
        }
        catch
        {
            return false;
        }
    }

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

    public static bool TryExportFromAdminKey(
        int hours,
        string? targetMachineId,
        int redeemWindowDays,
        string? label,
        out string token,
        out GiftTrialPayload? payload,
        out string error,
        string? customPrivateKeyPem = null)
    {
        token = string.Empty;
        payload = null;
        error = string.Empty;

        if (hours < MinHours || hours > MaxHours)
        {
            error = $"Thời lượng dùng thử phải từ {MinHours} giờ đến {MaxHours} giờ.";
            return false;
        }

        string pemText;
        if (!string.IsNullOrWhiteSpace(customPrivateKeyPem))
        {
            pemText = customPrivateKeyPem;
        }
        else
        {
            string pemPath = GetAdminPrivateKeyPath();
            if (!File.Exists(pemPath))
            {
                error = "Không tìm thấy khóa ký Admin (~/.matrixexamai/license_signing_key.pem) trên máy này.";
                return false;
            }
            pemText = File.ReadAllText(pemPath);
        }

        try
        {
            DateTime nowUtc = DateTime.UtcNow;
            int validWindow = Math.Clamp(redeemWindowDays <= 0 ? 30 : redeemWindowDays, 1, 365);
            string mid = string.IsNullOrWhiteSpace(targetMachineId) ? "*" : targetMachineId.Trim().ToUpperInvariant();
            string randHex = Convert.ToHexString(RandomNumberGenerator.GetBytes(4));
            string codeId = $"GT-{nowUtc:yyyyMMdd}-{randHex}";

            string displayLabel = string.IsNullOrWhiteSpace(label)
                ? (hours % 24 == 0 ? $"Quà tặng dùng thử {hours / 24} ngày" : $"Quà tặng dùng thử {hours} giờ")
                : label.Trim();

            var p = new GiftTrialPayload
            {
                Version = 1,
                Kind = "gift_trial",
                CodeId = codeId,
                MachineId = mid,
                Hours = hours,
                RedeemBeforeUtc = nowUtc.AddDays(validWindow).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
                IssuedAtUtc = nowUtc.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
                Label = displayLabel,
                Features = LocalTrialService.TrialFeatures.ToList()
            };

            string payloadJson = JsonSerializer.Serialize(p, CompactJsonOptions);
            byte[] payloadBytes = Encoding.UTF8.GetBytes(payloadJson);

            using var priv = ECDsa.Create();
            priv.ImportFromPem(pemText);
            byte[] sigBytes = priv.SignData(payloadBytes, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);

            // Tự kiểm chứng khớp với khóa công khai nhúng trong app
            if (!LicenseRpcClient.TryVerify(Convert.ToBase64String(payloadBytes), Convert.ToBase64String(sigBytes), out _))
            {
                error = "Khóa bí mật trên máy không khớp với khóa công khai nhúng trong MinNote.";
                return false;
            }

            token = TokenPrefix + ToBase64Url(payloadBytes) + "." + ToBase64Url(sigBytes);
            payload = p;
            return true;
        }
        catch (Exception ex)
        {
            error = $"Không thể ký khóa tặng dùng thử: {ex.Message}";
            return false;
        }
    }

    public static string ToBase64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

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
