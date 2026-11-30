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
using System.IO;
using System.Security.Cryptography;
using System.Text.Json;

namespace MinNote.Services;

public sealed record VaultPromptEntry(
    string Id,
    string Version,
    string Category,
    string Feature,
    bool IsPublic,
    string SystemTemplate,
    string? UserTemplate,
    string? SealedPayload);

public sealed record VaultConfigEntry(
    string Id,
    string Version,
    string Feature,
    bool IsPublic,
    string RawJson,
    string? SealedPayload);

/// <summary>
/// SEC-22: Nạp kho Prompt TikZ/AI và cấu hình lõi từ Resources/Whiteboard/assets/minnote.vault.mnsec (mn-vault/2.0).
/// Mọi mục nhạy cảm (ai_geo_system, tikz_optimize_*, mindmap_ai, math_ocr, mn_dsl_v3_opcodes) đều được mã hóa
/// riêng bằng khóa tính năng K_&lt;feature&gt; từ Supabase/Admin. Khi thực thi AI trong RAM C#, dịch vụ này
/// BẮT BUỘC lấy khóa K_&lt;feature&gt; đang hoạt động từ LicenseCapabilityService mới giải mã được prompt.
/// </summary>
public sealed class PromptVaultService
{
    public static PromptVaultService Instance { get; } = new();

    private readonly object _sync = new();
    private bool _loaded;
    private bool _ecdsaVerified;
    private bool _featureLocked;
    private byte _keyId;
    private string _schema = string.Empty;
    private string _vaultPath = string.Empty;
    private string _lastError = string.Empty;

    private readonly Dictionary<string, VaultPromptEntry> _prompts = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, VaultConfigEntry> _configs = new(StringComparer.OrdinalIgnoreCase);

    private PromptVaultService()
    {
    }

    public bool IsLoaded { get { EnsureLoaded(); return _loaded; } }
    public bool EcdsaVerified { get { EnsureLoaded(); return _ecdsaVerified; } }
    public bool IsFeatureLocked { get { EnsureLoaded(); return _featureLocked; } }
    public int PromptCount { get { EnsureLoaded(); return _prompts.Count; } }
    public int ConfigCount { get { EnsureLoaded(); return _configs.Count; } }
    public string LastError { get { lock (_sync) return _lastError; } }

    public bool EnsureLoaded(string? explicitVaultPath = null)
    {
        lock (_sync)
        {
            if (_loaded && string.IsNullOrWhiteSpace(explicitVaultPath))
            {
                return true;
            }

            byte[]? blob = null;
            string sourcePath = string.Empty;

            if (string.IsNullOrWhiteSpace(explicitVaultPath))
            {
                // Phase 2: Ưu tiên đọc minnote.vault.mnsec trực tiếp từ RAM trong container minnote.mnpak (không cần file rời trên ổ cứng)
                if (EncryptedAssetPackService.Instance.IsLoaded || EncryptedAssetPackService.Instance.EnsureLoaded())
                {
                    if (EncryptedAssetPackService.Instance.TryReadAsset("assets/minnote.vault.mnsec", out byte[] pakBytes, out _))
                    {
                        blob = pakBytes;
                        sourcePath = "mnpak://assets/minnote.vault.mnsec";
                    }
                }
            }

            if (blob == null)
            {
                string? path = ResolveVaultPath(explicitVaultPath);
                if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
                {
                    _lastError = "Không tìm thấy tệp kho bảo mật minnote.vault.mnsec.";
                    return false;
                }
                blob = File.ReadAllBytes(path);
                sourcePath = path;
            }

            try
            {
                MnSecOpenResult opened = MinNoteCryptoCodec.OpenMnSec1(blob);
                if (opened.ContentType != MinNoteCryptoCodec.ContentTypeVault)
                {
                    _lastError = "Loại nội dung trong minnote.vault.mnsec không hợp lệ.";
                    return false;
                }

                using var doc = JsonDocument.Parse(opened.PlainText);
                var root = doc.RootElement;

                _prompts.Clear();
                _configs.Clear();

                _schema = GetStr(root, "schema", "mn-vault/1.0");
                _featureLocked = root.TryGetProperty("featureLocked", out var flEl) && flEl.ValueKind == JsonValueKind.True;

                if (root.TryGetProperty("prompts", out var promptsEl) && promptsEl.ValueKind == JsonValueKind.Object)
                {
                    foreach (var prop in promptsEl.EnumerateObject())
                    {
                        var val = prop.Value;
                        if (val.ValueKind != JsonValueKind.Object) continue;
                        string id = GetStr(val, "id", prop.Name);
                        string version = GetStr(val, "version", "1.0.0");
                        string category = GetStr(val, "category", "general");
                        string feature = GetStr(val, "feature", "whiteboard");
                        bool isPublic = val.TryGetProperty("public", out var pubEl) && pubEl.ValueKind == JsonValueKind.True;
                        string sysTpl = GetStr(val, "systemTemplate", string.Empty);
                        string? userTpl = val.TryGetProperty("userTemplate", out var uEl) && uEl.ValueKind == JsonValueKind.String
                            ? uEl.GetString()
                            : null;
                        string? sealedVal = val.TryGetProperty("sealed", out var sEl) && sEl.ValueKind == JsonValueKind.String
                            ? sEl.GetString()
                            : null;
                        _prompts[id] = new VaultPromptEntry(id, version, category, feature, isPublic, sysTpl, userTpl, sealedVal);
                    }
                }

                if (root.TryGetProperty("configs", out var configsEl) && configsEl.ValueKind == JsonValueKind.Object)
                {
                    foreach (var prop in configsEl.EnumerateObject())
                    {
                        var val = prop.Value;
                        if (val.ValueKind != JsonValueKind.Object) continue;
                        string id = GetStr(val, "id", prop.Name);
                        string version = GetStr(val, "version", "1.0.0");
                        string feature = GetStr(val, "feature", "whiteboard");
                        bool isPublic = val.TryGetProperty("public", out var pubEl) && pubEl.ValueKind == JsonValueKind.True;
                        string? sealedVal = val.TryGetProperty("sealed", out var sEl) && sEl.ValueKind == JsonValueKind.String
                            ? sEl.GetString()
                            : null;
                        _configs[id] = new VaultConfigEntry(id, version, feature, isPublic, val.GetRawText(), sealedVal);
                    }
                }

                _vaultPath = sourcePath;
                _keyId = opened.KeyId;
                _ecdsaVerified = opened.EcdsaVerified;
                _lastError = string.Empty;
                _loaded = true;
                return true;
            }
            catch (Exception ex)
            {
                _lastError = ex.Message;
                _loaded = false;
                return false;
            }
        }
    }

    public string RequiredFeatureForPrompt(string? promptId)
    {
        if (string.IsNullOrWhiteSpace(promptId)) return LicenseGate.Whiteboard;
        EnsureLoaded();
        lock (_sync)
        {
            if (_prompts.TryGetValue(promptId.Trim(), out var entry) && !string.IsNullOrWhiteSpace(entry.Feature))
            {
                return entry.Feature;
            }
        }
        return LicenseGate.Whiteboard;
    }

    /// <summary>
    /// Giải mã System Prompt trong RAM C# bằng khóa tính năng K_&lt;feature&gt; từ LicenseCapabilityService.
    /// Nếu máy chưa có khóa tính năng hợp lệ từ Supabase/Admin → ném UnauthorizedAccessException (fail-closed).
    /// </summary>
    public string? ResolveSystemPrompt(string? promptId, string? fallbackSystemPrompt)
    {
        if (string.IsNullOrWhiteSpace(promptId))
            return fallbackSystemPrompt;

        EnsureLoaded();
        VaultPromptEntry? entry;
        lock (_sync)
        {
            _prompts.TryGetValue(promptId.Trim(), out entry);
        }
        if (entry == null) return fallbackSystemPrompt;

        if (!string.IsNullOrWhiteSpace(entry.SealedPayload))
        {
            if (!LicenseCapabilityService.Instance.TryGetFeatureKey(entry.Feature, out byte[] featureKey))
            {
                throw new UnauthorizedAccessException(
                    $"Không thể mở khóa tính năng AI \"{entry.Id}\": máy chưa nhận khóa tính năng \"{entry.Feature}\" hợp lệ từ Supabase/Quản trị viên.");
            }
            try
            {
                string decryptedJson = MinNoteCryptoCodec.OpenFeatureEntry(entry.SealedPayload, entry.Feature, entry.Id, featureKey);
                using var doc = JsonDocument.Parse(decryptedJson);
                return GetStr(doc.RootElement, "systemTemplate", string.Empty);
            }
            finally
            {
                CryptographicOperations.ZeroMemory(featureKey);
            }
        }

        if (!entry.IsPublic)
        {
            LicenseCapabilityService.Instance.RequireFeature(entry.Feature, $"Prompt AI ({entry.Id})");
        }
        return !string.IsNullOrWhiteSpace(entry.SystemTemplate) ? entry.SystemTemplate : fallbackSystemPrompt;
    }

    public string ResolveUserPrompt(string? promptId, string? providedUserPrompt)
    {
        if (!string.IsNullOrWhiteSpace(providedUserPrompt))
            return providedUserPrompt;

        if (string.IsNullOrWhiteSpace(promptId))
            return string.Empty;

        EnsureLoaded();
        VaultPromptEntry? entry;
        lock (_sync)
        {
            _prompts.TryGetValue(promptId.Trim(), out entry);
        }
        if (entry == null) return string.Empty;

        if (!string.IsNullOrWhiteSpace(entry.SealedPayload))
        {
            if (!LicenseCapabilityService.Instance.TryGetFeatureKey(entry.Feature, out byte[] featureKey))
            {
                throw new UnauthorizedAccessException(
                    $"Không thể mở khóa tính năng \"{entry.Id}\": thiếu khóa tính năng \"{entry.Feature}\" từ Supabase/Admin.");
            }
            try
            {
                string decryptedJson = MinNoteCryptoCodec.OpenFeatureEntry(entry.SealedPayload, entry.Feature, entry.Id, featureKey);
                using var doc = JsonDocument.Parse(decryptedJson);
                return GetStr(doc.RootElement, "userTemplate", string.Empty);
            }
            finally
            {
                CryptographicOperations.ZeroMemory(featureKey);
            }
        }

        return entry.UserTemplate ?? string.Empty;
    }

    /// <summary>Giải mã cấu hình tính năng lõi (vd: mn_dsl_v3_opcodes) chỉ khi RAM có khóa K_&lt;feature&gt; hợp lệ.</summary>
    public bool TryGetFeatureConfig(string id, out string rawJson)
    {
        rawJson = string.Empty;
        if (string.IsNullOrWhiteSpace(id)) return false;
        EnsureLoaded();
        VaultConfigEntry? entry;
        lock (_sync)
        {
            _configs.TryGetValue(id.Trim(), out entry);
        }
        if (entry == null) return false;

        if (!string.IsNullOrWhiteSpace(entry.SealedPayload))
        {
            if (!LicenseCapabilityService.Instance.TryGetFeatureKey(entry.Feature, out byte[] featureKey))
                return false;
            try
            {
                rawJson = MinNoteCryptoCodec.OpenFeatureEntry(entry.SealedPayload, entry.Feature, entry.Id, featureKey);
                return true;
            }
            catch (CryptographicException)
            {
                return false;
            }
            finally
            {
                CryptographicOperations.ZeroMemory(featureKey);
            }
        }

        rawJson = entry.RawJson;
        return true;
    }

    public bool TryGetPublicPrompt(string id, out VaultPromptEntry? entry)
    {
        entry = null;
        if (string.IsNullOrWhiteSpace(id)) return false;
        EnsureLoaded();
        lock (_sync)
        {
            if (_prompts.TryGetValue(id.Trim(), out var found) && found.IsPublic && string.IsNullOrWhiteSpace(found.SealedPayload))
            {
                entry = found;
                return true;
            }
            return false;
        }
    }

    public bool TryGetPublicConfig(string id, out string rawJson)
    {
        rawJson = string.Empty;
        if (string.IsNullOrWhiteSpace(id)) return false;
        EnsureLoaded();
        lock (_sync)
        {
            if (_configs.TryGetValue(id.Trim(), out var found) && found.IsPublic && string.IsNullOrWhiteSpace(found.SealedPayload))
            {
                rawJson = found.RawJson;
                return true;
            }
            return false;
        }
    }

    public object GetStatusSnapshot()
    {
        EnsureLoaded();
        lock (_sync)
        {
            return new
            {
                loaded = _loaded,
                schema = _schema,
                featureLocked = _featureLocked,
                promptCount = _prompts.Count,
                configCount = _configs.Count,
                ecdsaVerified = _ecdsaVerified,
                keyId = _keyId,
                capabilityActive = LicenseCapabilityService.Instance.IsActive,
                capabilityHasKeys = LicenseCapabilityService.Instance.HasCryptographicKeys,
                capabilitySource = LicenseCapabilityService.Instance.CurrentSource,
                error = _lastError
            };
        }
    }

    private static string? ResolveVaultPath(string? explicitVaultPath)
    {
        if (!string.IsNullOrWhiteSpace(explicitVaultPath) && File.Exists(explicitVaultPath))
            return explicitVaultPath;

        string baseDir = AppContext.BaseDirectory;
        string[] candidates =
        {
            Path.Combine(baseDir, "Resources", "Whiteboard", "assets", "minnote.vault.mnsec"),
            Path.Combine(baseDir, "minnote.vault.mnsec"),
            Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "Resources", "Whiteboard", "assets", "minnote.vault.mnsec")),
            Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "Resources", "Whiteboard", "assets", "minnote.vault.mnsec"))
        };

        foreach (string c in candidates)
        {
            if (File.Exists(c)) return c;
        }
        return null;
    }

    private static string GetStr(JsonElement el, string prop, string fallback) =>
        el.TryGetProperty(prop, out var p) && p.ValueKind == JsonValueKind.String
            ? (p.GetString() ?? fallback)
            : fallback;
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
