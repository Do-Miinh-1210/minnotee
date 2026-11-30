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
using System.Buffers.Binary;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace MinNote.Services;

public sealed record MnSecOpenResult(
    byte[] PlainBytes,
    string PlainText,
    byte Version,
    byte KeyId,
    byte Flags,
    byte ContentType,
    bool EcdsaVerified);

/// <summary>
/// Bộ mã hóa / giải mã chuẩn hóa MNSEC1 (gói nhị phân AES-256-GCM + Gzip + tùy chọn chữ ký ECDSA P-256)
/// và MNTOK1 (chuỗi ký tự gọn chỉ MinNote hiểu). Tương thích từng byte với scripts/build_vault.js và minnote-vault.js.
/// </summary>
public static class MinNoteCryptoCodec
{
    public const byte CurrentVersion = 1;
    public const byte DefaultKeyId = 1;
    public const byte FlagGzip = 0x01;
    public const byte FlagEcdsaSig = 0x02;

    public const byte ContentTypeVault = 0x01;
    public const byte ContentTypeGeoMotion = 0x02;
    public const byte ContentTypeConfig = 0x03;
    public const byte ContentTypeNotebook = 0x04;

    public const string TokenPrefix = "MNTOK1-";
    public const string ExportCopyright =
        "Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).";

    private static readonly byte[] MnSecMagic = "MNSEC1"u8.ToArray();

    // Split-assembled key material shards for KeyId = 0x01 (masked with 0x5A ^ ((idx * 7) & 0xFF)).
    // Byte-compatible with scripts/build_vault.js and Resources/Whiteboard/assets/minnote-vault.js.
    private static readonly byte[][] KeyShardsV1 =
    {
        new byte[] { 0x17, 0x33, 0xFD, 0x70, 0x87, 0xFF, 0x5B, 0x9C },
        new byte[] { 0xF3, 0x68, 0x3D, 0x6D, 0xED, 0x02, 0x4E, 0x8B },
        new byte[] { 0x12, 0xDB, 0x70, 0xE5, 0xDC, 0xBA, 0x5A, 0xA9 },
        new byte[] { 0x2E, 0xDC, 0x6B, 0xE0, 0x9F, 0x5F, 0xB1, 0x6B }
    };

    private static byte[] AssembleMasterIkm(byte keyId)
    {
        if (keyId != 1)
        {
            throw new CryptographicException($"Không hỗ trợ KeyId 0x{keyId:x2}.");
        }
        byte[] ikm = new byte[32];
        int idx = 0;
        for (int s = 0; s < KeyShardsV1.Length; s++)
        {
            byte[] shard = KeyShardsV1[s];
            for (int j = 0; j < shard.Length; j++, idx++)
            {
                ikm[idx] = (byte)(shard[j] ^ (0x5A ^ ((idx * 7) & 0xFF)));
            }
        }
        return ikm;
    }

    private static string PurposeForContentType(byte contentType) => contentType switch
    {
        ContentTypeVault => "vault",
        ContentTypeGeoMotion => "token",
        ContentTypeConfig => "config",
        ContentTypeNotebook => "notebook",
        _ => "vault"
    };

    internal static byte[] DeriveAesKey(byte keyId, string purpose)
    {
        byte[] ikm = AssembleMasterIkm(keyId);
        try
        {
            byte[] salt = Encoding.ASCII.GetBytes($"MinNote-SecVault-Salt-v1:{keyId:x2}");
            byte[] info = Encoding.ASCII.GetBytes($"MinNote-AES256GCM:{purpose}");
            return HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 32, salt, info);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(ikm);
        }
    }

    public static byte[] SealMnSec1(
        ReadOnlySpan<byte> plainBytes,
        byte contentType = ContentTypeGeoMotion,
        byte keyId = DefaultKeyId,
        bool compress = true)
    {
        byte[] payload = compress ? GzipCompress(plainBytes) : plainBytes.ToArray();
        byte flags = compress ? FlagGzip : (byte)0;

        byte[] header = new byte[22];
        Buffer.BlockCopy(MnSecMagic, 0, header, 0, 6);
        header[6] = CurrentVersion;
        header[7] = keyId;
        header[8] = flags;
        header[9] = contentType;
        RandomNumberGenerator.Fill(header.AsSpan(10, 12));

        byte[] cipher = new byte[payload.Length];
        byte[] tag = new byte[16];
        byte[] aesKey = DeriveAesKey(keyId, PurposeForContentType(contentType));
        try
        {
            using var gcm = new AesGcm(aesKey, 16);
            gcm.Encrypt(header.AsSpan(10, 12), payload, cipher, tag, header);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(aesKey);
        }

        byte[] result = new byte[22 + 4 + cipher.Length + 16];
        Buffer.BlockCopy(header, 0, result, 0, 22);
        BinaryPrimitives.WriteUInt32BigEndian(result.AsSpan(22, 4), (uint)cipher.Length);
        Buffer.BlockCopy(cipher, 0, result, 26, cipher.Length);
        Buffer.BlockCopy(tag, 0, result, 26 + cipher.Length, 16);
        return result;
    }

    public static MnSecOpenResult OpenMnSec1(ReadOnlySpan<byte> blob)
    {
        if (blob.Length < 22 + 4 + 16)
        {
            throw new CryptographicException("Gói MNSEC1 quá ngắn.");
        }
        if (!blob[..6].SequenceEqual(MnSecMagic))
        {
            throw new CryptographicException("Định dạng MNSEC1 không hợp lệ.");
        }

        byte version = blob[6];
        if (version != CurrentVersion)
        {
            throw new CryptographicException($"Phiên bản MNSEC1 không được hỗ trợ: {version}.");
        }

        byte keyId = blob[7];
        byte flags = blob[8];
        byte contentType = blob[9];
        ReadOnlySpan<byte> header = blob[..22];
        ReadOnlySpan<byte> nonce = blob.Slice(10, 12);

        uint cipherLenU32 = BinaryPrimitives.ReadUInt32BigEndian(blob.Slice(22, 4));
        if (cipherLenU32 > int.MaxValue - 64)
        {
            throw new CryptographicException("Kích thước dữ liệu MNSEC1 không hợp lệ.");
        }
        int cipherLen = (int)cipherLenU32;
        int cipherStart = 26;
        int cipherEnd = cipherStart + cipherLen;
        int tagEnd = cipherEnd + 16;

        if (tagEnd > blob.Length)
        {
            throw new CryptographicException("Dữ liệu MNSEC1 bị cắt cụt.");
        }

        bool ecdsaVerified = false;
        if ((flags & FlagEcdsaSig) != 0)
        {
            if (tagEnd + 2 > blob.Length)
            {
                throw new CryptographicException("Thiếu độ dài chữ ký số trong gói MNSEC1.");
            }
            ushort sigLen = BinaryPrimitives.ReadUInt16BigEndian(blob.Slice(tagEnd, 2));
            int sigStart = tagEnd + 2;
            int sigEnd = sigStart + sigLen;
            if (sigEnd > blob.Length)
            {
                throw new CryptographicException("Chữ ký số trong gói MNSEC1 bị cắt cụt.");
            }
            using var ecdsa = ECDsa.Create();
            ecdsa.ImportFromPem(LicenseRpcClient.VerificationKeyPem);
            if (!ecdsa.VerifyData(
                    blob[..tagEnd],
                    blob.Slice(sigStart, sigLen),
                    HashAlgorithmName.SHA256,
                    DSASignatureFormat.Rfc3279DerSequence))
            {
                throw new CryptographicException("Chữ ký số ECDSA P-256 của gói MNSEC1 không hợp lệ.");
            }
            ecdsaVerified = true;
        }

        byte[] decrypted = new byte[cipherLen];
        byte[] aesKey = DeriveAesKey(keyId, PurposeForContentType(contentType));
        try
        {
            using var gcm = new AesGcm(aesKey, 16);
            gcm.Decrypt(nonce, blob.Slice(cipherStart, cipherLen), blob.Slice(cipherEnd, 16), decrypted, header);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(aesKey);
        }

        byte[] plainBytes = (flags & FlagGzip) != 0 ? GzipDecompress(decrypted) : decrypted;
        string plainText = Encoding.UTF8.GetString(plainBytes);
        return new MnSecOpenResult(plainBytes, plainText, version, keyId, flags, contentType, ecdsaVerified);
    }

    public static string EncodeMnTok1(string rawJson, byte keyId = DefaultKeyId, bool compress = true)
    {
        string normalizedJson = EnsureExportCopyright(rawJson);
        byte[] plainBytes = Encoding.UTF8.GetBytes(normalizedJson);
        byte[] payload = compress ? GzipCompress(plainBytes) : plainBytes;
        byte flags = compress ? FlagGzip : (byte)0;

        byte[] nonce = new byte[12];
        RandomNumberGenerator.Fill(nonce);

        string kidHex = $"{keyId:x2}";
        string flagsHex = $"{flags:x2}";
        byte[] aad = Encoding.ASCII.GetBytes($"MNTOK1-{kidHex}:{flagsHex}");

        byte[] cipher = new byte[payload.Length];
        byte[] tag = new byte[16];
        byte[] aesKey = DeriveAesKey(keyId, "token");
        try
        {
            using var gcm = new AesGcm(aesKey, 16);
            gcm.Encrypt(nonce, payload, cipher, tag, aad);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(aesKey);
        }

        byte[] body = new byte[1 + 12 + cipher.Length + 16];
        body[0] = flags;
        Buffer.BlockCopy(nonce, 0, body, 1, 12);
        Buffer.BlockCopy(cipher, 0, body, 13, cipher.Length);
        Buffer.BlockCopy(tag, 0, body, 13 + cipher.Length, 16);

        return $"MNTOK1-{kidHex}.{ToBase64Url(body)}";
    }

    public static bool TryDecodeMnTok1(string? rawToken, out string json, out byte keyId, out string error)
    {
        json = string.Empty;
        keyId = 0;
        error = string.Empty;

        string clean = StripWhitespace(rawToken);
        if (!clean.StartsWith(TokenPrefix, StringComparison.OrdinalIgnoreCase))
        {
            error = "Chuỗi không bắt đầu bằng tiền tố MNTOK1-.";
            return false;
        }

        string rest = clean[TokenPrefix.Length..];
        int dot = rest.IndexOf('.');
        if (dot != 2 || dot >= rest.Length - 1 || rest.IndexOf('.', dot + 1) >= 0)
        {
            error = "Cấu trúc chuỗi MNTOK1 không hợp lệ.";
            return false;
        }

        string kidHex = rest[..2].ToLowerInvariant();
        if (!byte.TryParse(kidHex, System.Globalization.NumberStyles.HexNumber, null, out keyId))
        {
            error = "Mã khóa KeyId trong MNTOK1 không hợp lệ.";
            return false;
        }

        if (!GiftTrialKeyService.TryFromBase64Url(rest[(dot + 1)..], out byte[] body))
        {
            error = "Dữ liệu Base64Url của MNTOK1 không hợp lệ.";
            return false;
        }
        if (body.Length < 1 + 12 + 16)
        {
            error = "Dữ liệu MNTOK1 quá ngắn.";
            return false;
        }

        byte flags = body[0];
        ReadOnlySpan<byte> nonce = body.AsSpan(1, 12);
        int cipherLen = body.Length - 1 - 12 - 16;
        ReadOnlySpan<byte> cipher = body.AsSpan(13, cipherLen);
        ReadOnlySpan<byte> tag = body.AsSpan(body.Length - 16, 16);
        byte[] aad = Encoding.ASCII.GetBytes($"MNTOK1-{kidHex}:{flags:x2}");

        byte[] decrypted = new byte[cipherLen];
        byte[] aesKey = DeriveAesKey(keyId, "token");
        try
        {
            using var gcm = new AesGcm(aesKey, 16);
            gcm.Decrypt(nonce, cipher, tag, decrypted, aad);
        }
        catch (CryptographicException)
        {
            error = "Giải mã MNTOK1 thất bại (dữ liệu đã bị sửa đổi hoặc sai khóa).";
            return false;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(aesKey);
        }

        try
        {
            byte[] plainBytes = (flags & FlagGzip) != 0 ? GzipDecompress(decrypted) : decrypted;
            json = Encoding.UTF8.GetString(plainBytes);
            return true;
        }
        catch (Exception ex)
        {
            error = $"Giải nén MNTOK1 thất bại: {ex.Message}";
            return false;
        }
    }

    public static readonly string[] CanonicalFeatures = { "whiteboard", "tikz", "mindmap", "bank" };

    public static byte[] DeriveFeatureKeyFromAdminPrivateKey(ECDsa adminPrivateKey, string featureName)
    {
        var param = adminPrivateKey.ExportParameters(true);
        if (param.D == null || param.D.Length == 0)
        {
            throw new CryptographicException("Khóa bí mật ECDSA P-256 thiếu tham số D.");
        }
        byte[] d32 = new byte[32];
        if (param.D.Length >= 32)
        {
            Buffer.BlockCopy(param.D, param.D.Length - 32, d32, 0, 32);
        }
        else
        {
            Buffer.BlockCopy(param.D, 0, d32, 32 - param.D.Length, param.D.Length);
        }
        try
        {
            string feat = (featureName ?? "whiteboard").Trim().ToLowerInvariant();
            byte[] salt = Encoding.ASCII.GetBytes("MinNote-FeatureMaster-v1");
            byte[] info = Encoding.ASCII.GetBytes($"MinNote-FKey:{feat}");
            return HKDF.DeriveKey(HashAlgorithmName.SHA256, d32, 32, salt, info);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(d32);
            if (param.D != null) CryptographicOperations.ZeroMemory(param.D);
        }
    }

    internal static byte[] DeriveKeyBundleWrapKey(string featureName, string bindingId, string wrapScope, byte keyId = DefaultKeyId)
    {
        byte[] ikm = AssembleMasterIkm(keyId);
        try
        {
            string feat = (featureName ?? "whiteboard").Trim().ToLowerInvariant();
            string bind = (bindingId ?? string.Empty).Trim().ToUpperInvariant();
            string scope = (wrapScope ?? string.Empty).Trim();
            byte[] salt = Encoding.UTF8.GetBytes($"MinNote-KBWrap-v1:{bind}");
            byte[] info = Encoding.UTF8.GetBytes($"Wrap:{feat}:{scope}");
            return HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 32, salt, info);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(ikm);
        }
    }

    public static System.Collections.Generic.Dictionary<string, byte[]> UnwrapFeatureKeyBundle(
        System.Collections.Generic.IReadOnlyDictionary<string, string>? kbMap,
        string bindingId,
        string wrapScope,
        byte keyId = DefaultKeyId)
    {
        var result = new System.Collections.Generic.Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
        if (kbMap == null || kbMap.Count == 0) return result;

        string bind = (bindingId ?? string.Empty).Trim().ToUpperInvariant();
        string scope = (wrapScope ?? string.Empty).Trim();

        foreach (var kv in kbMap)
        {
            string feat = (kv.Key ?? string.Empty).Trim().ToLowerInvariant();
            if (Array.IndexOf(CanonicalFeatures, feat) < 0 || string.IsNullOrWhiteSpace(kv.Value)) continue;
            if (!GiftTrialKeyService.TryFromBase64Url(kv.Value.Trim(), out byte[] packed) || packed.Length < 12 + 32 + 16)
                continue;

            ReadOnlySpan<byte> nonce = packed.AsSpan(0, 12);
            int cipherLen = packed.Length - 12 - 16;
            ReadOnlySpan<byte> cipher = packed.AsSpan(12, cipherLen);
            ReadOnlySpan<byte> tag = packed.AsSpan(packed.Length - 16, 16);
            byte[] aad = Encoding.UTF8.GetBytes($"KB1:{feat}:{bind}:{scope}");
            byte[] wrapKey = DeriveKeyBundleWrapKey(feat, bind, scope, keyId);
            byte[] plainKey = new byte[cipherLen];
            try
            {
                using var gcm = new AesGcm(wrapKey, 16);
                gcm.Decrypt(nonce, cipher, tag, plainKey, aad);
                if (plainKey.Length == 32)
                {
                    result[feat] = plainKey;
                }
            }
            catch (CryptographicException)
            {
                CryptographicOperations.ZeroMemory(plainKey);
            }
            finally
            {
                CryptographicOperations.ZeroMemory(wrapKey);
            }
        }
        return result;
    }

    public static string OpenFeatureEntry(string sealedB64Url, string featureName, string entryId, ReadOnlySpan<byte> featureKey)
    {
        if (featureKey.Length != 32)
        {
            throw new CryptographicException($"Khóa tính năng '{featureName}' không hợp lệ.");
        }
        if (!GiftTrialKeyService.TryFromBase64Url(sealedB64Url, out byte[] packed) || packed.Length < 12 + 16)
        {
            throw new CryptographicException($"Dữ liệu mã hóa mục '{entryId}' không hợp lệ.");
        }
        string feat = (featureName ?? "whiteboard").Trim().ToLowerInvariant();
        ReadOnlySpan<byte> nonce = packed.AsSpan(0, 12);
        int cipherLen = packed.Length - 12 - 16;
        ReadOnlySpan<byte> cipher = packed.AsSpan(12, cipherLen);
        ReadOnlySpan<byte> tag = packed.AsSpan(packed.Length - 16, 16);
        byte[] aad = Encoding.UTF8.GetBytes($"MNFV2:{feat}:{entryId}");
        byte[] plain = new byte[cipherLen];
        using var gcm = new AesGcm(featureKey, 16);
        gcm.Decrypt(nonce, cipher, tag, plain, aad);
        return Encoding.UTF8.GetString(plain);
    }

    private static string EnsureExportCopyright(string rawJson)
    {
        try
        {
            JsonNode? node = JsonNode.Parse(rawJson);
            if (node is JsonObject obj && !obj.ContainsKey("$copyright"))
            {
                var ordered = new JsonObject { ["$copyright"] = ExportCopyright };
                foreach (var kv in obj)
                {
                    ordered[kv.Key] = kv.Value?.DeepClone();
                }
                return ordered.ToJsonString();
            }
            return node != null ? node.ToJsonString() : rawJson;
        }
        catch (JsonException)
        {
            return rawJson;
        }
    }

    private static string StripWhitespace(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var sb = new StringBuilder(raw.Length);
        foreach (char c in raw)
        {
            if (!char.IsWhiteSpace(c)) sb.Append(c);
        }
        return sb.ToString();
    }

    public static string ToBase64Url(ReadOnlySpan<byte> bytes) =>
        Convert.ToBase64String(bytes)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');

    private static byte[] GzipCompress(ReadOnlySpan<byte> data)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.SmallestSize, leaveOpen: true))
        {
            gz.Write(data);
        }
        return ms.ToArray();
    }

    private static byte[] GzipDecompress(ReadOnlySpan<byte> data)
    {
        using var input = new MemoryStream(data.ToArray());
        using var gz = new GZipStream(input, CompressionMode.Decompress);
        using var output = new MemoryStream();
        gz.CopyTo(output);
        return output.ToArray();
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
