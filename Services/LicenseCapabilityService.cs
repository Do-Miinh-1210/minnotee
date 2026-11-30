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
using System.Text.Json;

namespace MinNote.Services;

/// <summary>
/// SEC-22: Trung tâm nắm giữ Năng lực Mật mã (Cryptographic Feature Capability) trong RAM.
/// Thay vì chỉ kiểm tra bool IsLicensed ở UI, mọi tính năng lõi (Prompt Vault, AI Dựng hình,
/// Biên dịch MN-DSL/3, Xuất TikZ, EMF, Ghi hình, Ngân hàng câu hỏi) đều bắt buộc lấy khóa
/// 32-byte K_&lt;feature&gt; được giải bọc từ payload có chữ ký ECDSA P-256 của Supabase/Admin.
/// Không có xác thực hợp lệ → trong RAM hoàn toàn không có khóa → các tính năng lõi lỗi ngay.
/// </summary>
public sealed class LicenseCapabilityService
{
    public static LicenseCapabilityService Instance { get; } = new();

    private readonly object _sync = new();
    private readonly Dictionary<string, byte[]> _featureKeys = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _grantedFeatures = new(StringComparer.OrdinalIgnoreCase);
    private string _sessionToken = string.Empty;
    private string _boundMachineId = string.Empty;
    private DateTime? _expiresUtc;
    private string _source = "none";
    private bool _active;

    public event EventHandler? CapabilityChanged;

    private LicenseCapabilityService()
    {
    }

    public bool IsActive
    {
        get
        {
            lock (_sync)
            {
                return _active && !IsLeaseExpiredLocked();
            }
        }
    }

    public bool HasCryptographicKeys
    {
        get
        {
            lock (_sync)
            {
                return _active && !IsLeaseExpiredLocked() && _featureKeys.Count > 0;
            }
        }
    }

    public string CurrentSource
    {
        get { lock (_sync) return _source; }
    }

    public string CurrentSessionToken
    {
        get
        {
            lock (_sync)
            {
                return (_active && !IsLeaseExpiredLocked()) ? _sessionToken : string.Empty;
            }
        }
    }

    /// <summary>Xóa sạch toàn bộ khóa tính năng khỏi RAM (ZeroMemory) khi khóa app hoặc hết hạn.</summary>
    public void Clear()
    {
        bool hadState;
        lock (_sync)
        {
            hadState = _active || _featureKeys.Count > 0 || _grantedFeatures.Count > 0;
            ClearLocked();
        }
        if (hadState) CapabilityChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Đồng bộ trạng thái Capability trực tiếp từ LicenseInfo bằng cách TỰ XÁC MINH LẠI chữ ký ECDSA P-256
    /// (không tin cờ bool đơn thuần). Nếu hợp lệ thì giải bọc key_bundle (kb) vào RAM.
    /// </summary>
    public bool SyncFromLicense(LicenseInfo? info, string currentMachineId)
    {
        string mid = (currentMachineId ?? string.Empty).Trim().ToUpperInvariant();
        bool activated = false;

        lock (_sync)
        {
            ClearLocked();

            if (info == null || !info.IsActive || info.IsExpired || info.IsTrialTampered)
            {
                goto Done;
            }

            // 1. Máy Quản trị viên: tự xác minh lại trực tiếp file khóa bí mật ECDSA P-256 trên ổ đĩa
            if (info.IsAdminMachine && TryDeriveAdminKeysLocked(mid))
            {
                activated = true;
                goto Done;
            }

            // 2. Bản quyền / Dùng thử 1 ngày / Offline Lease có chữ ký ECDSA P-256 từ Supabase hoặc Admin_MatrixExamAI
            if (info.IsServerSigned &&
                !string.IsNullOrWhiteSpace(info.ServerPayload) &&
                !string.IsNullOrWhiteSpace(info.ServerSignature))
            {
                if (TryActivateFromServerSignedLocked(info.ServerPayload, info.ServerSignature, mid))
                {
                    activated = true;
                    goto Done;
                }
            }

            // 3. Khóa tặng dùng thử MNTRIAL-... có chữ ký ECDSA P-256 từ Admin_MatrixExamAI
            if (info.IsGiftTrial && !string.IsNullOrWhiteSpace(info.GiftProofToken))
            {
                if (TryActivateFromGiftTokenLocked(info.GiftProofToken, mid, info.TrialExpiresUtc))
                {
                    activated = true;
                    goto Done;
                }
            }
        }

    Done:
        CapabilityChanged?.Invoke(this, EventArgs.Empty);
        return activated;
    }

    /// <summary>
    /// Kiểm tra & yêu cầu năng lực bản quyền cho một tính năng lõi.
    /// Ném UnauthorizedAccessException nếu máy chưa được Supabase/Admin cấp quyền hoặc đã hết hạn.
    /// </summary>
    public void RequireFeature(string featureId, string operationName, bool requireCryptoKey = false)
    {
        string feat = NormalizeFeature(featureId);
        lock (_sync)
        {
            if (!_active || IsLeaseExpiredLocked())
            {
                ClearLocked();
                throw new UnauthorizedAccessException(
                    $"Tính năng \"{operationName}\" bị khóa: chưa có xác thực bản quyền MinNote hợp lệ từ Supabase/Quản trị viên.");
            }

            if (!_grantedFeatures.Contains(feat) && !_grantedFeatures.Contains("all"))
            {
                throw new UnauthorizedAccessException(
                    $"Gói bản quyền hiện tại chưa bao gồm quyền sử dụng \"{operationName}\" ({feat}).");
            }

            if (requireCryptoKey && !_featureKeys.ContainsKey(feat))
            {
                throw new UnauthorizedAccessException(
                    $"Thiếu khóa mật mã tính năng \"{feat}\" từ máy chủ Supabase/Admin. Vui lòng kết nối mạng và bấm \"Kiểm tra lại\" hoặc nhờ Quản trị viên ký lại bản quyền.");
            }
        }
    }

    /// <summary>Lấy bản sao 32-byte khóa AES-256 của tính năng (chỉ thành công khi đã xác thực ECDSA và còn hạn).</summary>
    public bool TryGetFeatureKey(string featureId, out byte[] keyCopy)
    {
        keyCopy = Array.Empty<byte>();
        string feat = NormalizeFeature(featureId);
        lock (_sync)
        {
            if (!_active || IsLeaseExpiredLocked())
            {
                ClearLocked();
                return false;
            }
            if (_featureKeys.TryGetValue(feat, out byte[]? key) && key != null && key.Length == 32)
            {
                keyCopy = new byte[32];
                Buffer.BlockCopy(key, 0, keyCopy, 0, 32);
                return true;
            }
            return false;
        }
    }

    public bool ValidateSessionToken(string? suppliedToken)
    {
        if (string.IsNullOrWhiteSpace(suppliedToken)) return false;
        lock (_sync)
        {
            if (!_active || IsLeaseExpiredLocked() || string.IsNullOrEmpty(_sessionToken)) return false;
            byte[] a = System.Text.Encoding.ASCII.GetBytes(_sessionToken);
            byte[] b = System.Text.Encoding.ASCII.GetBytes(suppliedToken.Trim());
            return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
        }
    }

    /// <summary>Xuất gói trạng thái Capability gửi sang WebView2 (MN_CAPABILITY_SYNC).</summary>
    public object BuildWebViewCapabilityPayload()
    {
        lock (_sync)
        {
            if (!_active || IsLeaseExpiredLocked())
            {
                ClearLocked();
                return new
                {
                    active = false,
                    locked = true,
                    source = "none",
                    sessionToken = string.Empty,
                    features = Array.Empty<string>(),
                    featureKeysB64 = new Dictionary<string, string>(),
                    expiresUtc = (string?)null
                };
            }

            var keysB64 = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var kv in _featureKeys)
            {
                keysB64[kv.Key] = MinNoteCryptoCodec.ToBase64Url(kv.Value);
            }

            return new
            {
                active = true,
                locked = false,
                source = _source,
                sessionToken = _sessionToken,
                features = _grantedFeatures.OrderBy(x => x).ToArray(),
                featureKeysB64 = keysB64,
                expiresUtc = _expiresUtc?.ToString("o")
            };
        }
    }

    private bool TryDeriveAdminKeysLocked(string mid)
    {
        try
        {
            string pem = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                ".matrixexamai",
                "license_signing_key.pem");
            if (!File.Exists(pem)) return false;
            using var priv = ECDsa.Create();
            priv.ImportFromPem(File.ReadAllText(pem));

            // Challenge-response verify private key matches embedded MinNote public key
            byte[] challenge = RandomNumberGenerator.GetBytes(32);
            byte[] sig = priv.SignData(challenge, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
            if (!LicenseRpcClient.TryVerify(Convert.ToBase64String(challenge), Convert.ToBase64String(sig), out _))
                return false;

            foreach (string feat in MinNoteCryptoCodec.CanonicalFeatures)
            {
                _featureKeys[feat] = MinNoteCryptoCodec.DeriveFeatureKeyFromAdminPrivateKey(priv, feat);
                _grantedFeatures.Add(feat);
            }
            _grantedFeatures.Add("all");
            _boundMachineId = mid;
            _expiresUtc = null;
            _source = "admin_key";
            _sessionToken = MinNoteCryptoCodec.ToBase64Url(RandomNumberGenerator.GetBytes(24));
            _active = true;
            return true;
        }
        catch
        {
            ClearLocked();
            return false;
        }
    }

    private bool TryActivateFromServerSignedLocked(string payloadB64, string signatureB64, string mid)
    {
        if (!LicenseRpcClient.TryVerify(payloadB64, signatureB64, out string payloadJson))
            return false;

        try
        {
            using var doc = JsonDocument.Parse(payloadJson);
            var root = doc.RootElement;

            string signedMid = GetStr(root, "machine_id").Trim().ToUpperInvariant();
            if (!string.Equals(signedMid, mid, StringComparison.OrdinalIgnoreCase))
                return false;

            string status = GetStr(root, "status").Trim().ToLowerInvariant();
            if (status != "active" && status != "trial")
                return false;

            DateTime nowUtc = DateTime.UtcNow;
            DateTime? effectiveExpUtc = null;

            // Check exact UTC trial expiration if present
            string trialExpStr = GetStr(root, "trial_expires_utc");
            if (!string.IsNullOrWhiteSpace(trialExpStr))
            {
                if (!DateTime.TryParse(trialExpStr, CultureInfo.InvariantCulture,
                        DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out DateTime trialExp)
                    || nowUtc >= trialExp)
                {
                    return false;
                }
                effectiveExpUtc = trialExp;
            }
            else
            {
                string expiryStr = GetStr(root, "expiry");
                DateTime? parsedExp = LicenseInfo.ParseExpiryUtc(expiryStr);
                if (parsedExp.HasValue)
                {
                    if (nowUtc.Date > parsedExp.Value.Date) return false;
                    effectiveExpUtc = parsedExp.Value.Date.AddDays(1);
                }
            }

            // Check offline lease expiration if embedded (lease_exp)
            string leaseExpStr = GetStr(root, "lease_exp");
            if (!string.IsNullOrWhiteSpace(leaseExpStr))
            {
                if (DateTime.TryParse(leaseExpStr, CultureInfo.InvariantCulture,
                        DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out DateTime leaseExp))
                {
                    if (nowUtc >= leaseExp) return false;
                    if (effectiveExpUtc == null || leaseExp < effectiveExpUtc.Value)
                        effectiveExpUtc = leaseExp;
                }
            }

            // Extract granted features
            var built = SupabaseLicenseService.BuildLicenseFromRow(root, mid);
            if (!built.IsActive || built.IsExpired) return false;
            PopulateGrantedFeaturesLocked(built);

            // Unwrap cryptographic key_bundle (kb) if present
            string signedAt = GetStr(root, "signed_at");
            if (root.TryGetProperty("kb", out var kbEl) && kbEl.ValueKind == JsonValueKind.Object)
            {
                var kbMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                foreach (var prop in kbEl.EnumerateObject())
                {
                    if (prop.Value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(prop.Value.GetString()))
                    {
                        kbMap[prop.Name] = prop.Value.GetString()!;
                    }
                }
                var unwrapped = MinNoteCryptoCodec.UnwrapFeatureKeyBundle(kbMap, signedMid, signedAt);
                foreach (var kv in unwrapped)
                {
                    _featureKeys[kv.Key] = kv.Value;
                }
            }

            _boundMachineId = mid;
            _expiresUtc = effectiveExpUtc;
            _source = status == "trial" ? "supabase_trial" : "supabase_signed";
            _sessionToken = MinNoteCryptoCodec.ToBase64Url(RandomNumberGenerator.GetBytes(24));
            _active = true;
            return true;
        }
        catch
        {
            ClearLocked();
            return false;
        }
    }

    private bool TryActivateFromGiftTokenLocked(string rawGiftToken, string mid, DateTime? activeTrialExpUtc)
    {
        if (!GiftTrialKeyService.TryVerifyToken(rawGiftToken, mid, DateTime.UtcNow, checkRedeemDeadline: false, out var payload, out _, out _)
            || payload == null)
        {
            return false;
        }
        if (activeTrialExpUtc.HasValue && DateTime.UtcNow >= activeTrialExpUtc.Value)
        {
            return false;
        }

        foreach (string f in payload.Features)
        {
            _grantedFeatures.Add(NormalizeFeature(f));
        }
        if (_grantedFeatures.Count == 0)
        {
            foreach (string f in MinNoteCryptoCodec.CanonicalFeatures) _grantedFeatures.Add(f);
        }

        if (payload.KeyBundle != null && payload.KeyBundle.Count > 0)
        {
            string bind = string.IsNullOrWhiteSpace(payload.MachineId) || payload.MachineId.Trim() == "*"
                ? payload.CodeId.Trim().ToUpperInvariant()
                : mid;
            var unwrapped = MinNoteCryptoCodec.UnwrapFeatureKeyBundle(payload.KeyBundle, bind, payload.IssuedAtUtc);
            foreach (var kv in unwrapped)
            {
                _featureKeys[kv.Key] = kv.Value;
            }
        }

        _boundMachineId = mid;
        _expiresUtc = activeTrialExpUtc;
        _source = "admin_gift_trial";
        _sessionToken = MinNoteCryptoCodec.ToBase64Url(RandomNumberGenerator.GetBytes(24));
        _active = true;
        return true;
    }

    private void PopulateGrantedFeaturesLocked(LicenseInfo built)
    {
        string tier = (built.Tier ?? string.Empty).Trim().ToUpperInvariant();
        if (tier is "ULTRA" or "VIP" or "PREMIUM")
        {
            _grantedFeatures.Add("all");
            foreach (string f in MinNoteCryptoCodec.CanonicalFeatures) _grantedFeatures.Add(f);
        }
        foreach (string f in built.Features)
        {
            string nf = NormalizeFeature(f);
            _grantedFeatures.Add(nf);
            if (nf == "minnote")
            {
                _grantedFeatures.Add("whiteboard");
                _grantedFeatures.Add("mindmap");
            }
            else if (nf == "all")
            {
                foreach (string cf in MinNoteCryptoCodec.CanonicalFeatures) _grantedFeatures.Add(cf);
            }
        }
    }

    private bool IsLeaseExpiredLocked() =>
        _expiresUtc.HasValue && DateTime.UtcNow >= _expiresUtc.Value;

    private void ClearLocked()
    {
        foreach (var kv in _featureKeys)
        {
            if (kv.Value != null) CryptographicOperations.ZeroMemory(kv.Value);
        }
        _featureKeys.Clear();
        _grantedFeatures.Clear();
        _sessionToken = string.Empty;
        _boundMachineId = string.Empty;
        _expiresUtc = null;
        _source = "none";
        _active = false;
    }

    private static string NormalizeFeature(string? featureId)
    {
        string f = (featureId ?? "whiteboard").Trim().ToLowerInvariant();
        return f switch
        {
            "ai_geo" or "motion" or "geometry" => "tikz",
            "ocr" or "board" or "emf" or "record" => "whiteboard",
            _ => f
        };
    }

    private static string GetStr(JsonElement root, string name) =>
        root.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? (p.GetString() ?? string.Empty) : string.Empty;
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
