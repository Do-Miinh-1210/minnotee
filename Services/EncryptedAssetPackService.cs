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
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MinNote.Services;

/// <summary>
/// Phase 2 Security: Giải mã container tài nguyên Whiteboard (Resources/minnote.mnpak, định dạng MNPAK1)
/// trực tiếp vào RAM để phục vụ WebView2 qua WebResourceRequested mà KHÔNG giải nén bất kỳ tệp .js/.css/.html nào ra ổ cứng.
/// </summary>
public sealed class EncryptedAssetPackService
{
    public static EncryptedAssetPackService Instance { get; } = new();

    private static readonly byte[] Magic = "MNPAK1"u8.ToArray();
    private const byte Version = 1;
    private const byte FlagGzip = 0x01;
    private const byte FlagEcdsaSig = 0x02;

    private sealed class PakIndexRoot
    {
        [JsonPropertyName("v")]
        public int Version { get; set; }

        [JsonPropertyName("files")]
        public List<PakEntry> Files { get; set; } = new();
    }

    private sealed class PakEntry
    {
        [JsonPropertyName("p")]
        public string Path { get; set; } = string.Empty;

        [JsonPropertyName("o")]
        public long Offset { get; set; }

        [JsonPropertyName("l")]
        public int Length { get; set; }

        [JsonPropertyName("s")]
        public int RawSize { get; set; }

        [JsonPropertyName("f")]
        public byte Flags { get; set; }

        [JsonPropertyName("m")]
        public string Mime { get; set; } = "application/octet-stream";

        [JsonPropertyName("h")]
        public string Sha256 { get; set; } = string.Empty;
    }

    private readonly object _sync = new();
    private bool _loaded;
    private bool _ecdsaVerified;
    private byte _keyId = MinNoteCryptoCodec.DefaultKeyId;
    private byte[] _pakBytes = Array.Empty<byte>();
    private byte[] _aesKey = Array.Empty<byte>();
    private int _dataStart;
    private string _pakPath = string.Empty;
    private string _lastError = string.Empty;

    private readonly Dictionary<string, PakEntry> _index = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, byte[]> _ramCache = new(StringComparer.OrdinalIgnoreCase);

    private EncryptedAssetPackService()
    {
    }

    public bool IsLoaded { get { lock (_sync) return _loaded; } }
    public bool EcdsaVerified { get { lock (_sync) return _ecdsaVerified; } }
    public int FileCount { get { lock (_sync) return _index.Count; } }
    public string PakPath { get { lock (_sync) return _pakPath; } }
    public string LastError { get { lock (_sync) return _lastError; } }

    public static string? FindPakPath()
    {
        string baseDir = AppContext.BaseDirectory;
        string[] candidates =
        {
            Path.Combine(baseDir, "Resources", "minnote.mnpak"),
            Path.Combine(baseDir, "minnote.mnpak"),
            Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "Resources", "minnote.mnpak"))
        };
        foreach (string c in candidates)
        {
            if (File.Exists(c)) return c;
        }
        return null;
    }

    public bool EnsureLoaded(string? explicitPakPath = null, Action<string>? log = null)
    {
        lock (_sync)
        {
            if (_loaded && string.IsNullOrWhiteSpace(explicitPakPath))
                return true;

            string? path = !string.IsNullOrWhiteSpace(explicitPakPath) ? explicitPakPath : FindPakPath();
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
            {
                _lastError = "Không tìm thấy gói tài nguyên bảo mật Resources/minnote.mnpak.";
                return false;
            }

            try
            {
                byte[] blob = File.ReadAllBytes(path);
                if (blob.Length < 22 + 4 + 16 || !blob.AsSpan(0, 6).SequenceEqual(Magic))
                {
                    _lastError = "Định dạng header MNPAK1 không hợp lệ.";
                    return false;
                }
                if (blob[6] != Version)
                {
                    _lastError = $"Phiên bản MNPAK1 không được hỗ trợ: {blob[6]}.";
                    return false;
                }

                byte keyId = blob[7];
                byte flags = blob[8];
                ReadOnlySpan<byte> header = blob.AsSpan(0, 22);
                ReadOnlySpan<byte> idxNonce = blob.AsSpan(10, 12);
                uint idxLenU32 = BinaryPrimitives.ReadUInt32BigEndian(blob.AsSpan(22, 4));
                if (idxLenU32 > int.MaxValue - 64)
                {
                    _lastError = "Kích thước mục lục MNPAK1 không hợp lệ.";
                    return false;
                }
                int idxLen = (int)idxLenU32;
                int idxEnd = 26 + idxLen;
                int idxTagEnd = idxEnd + 16;
                if (idxTagEnd > blob.Length)
                {
                    _lastError = "Mục lục MNPAK1 bị cắt cụt.";
                    return false;
                }

                int dataStart = idxTagEnd;
                bool ecdsaVerified = false;
                if ((flags & FlagEcdsaSig) != 0)
                {
                    if (idxTagEnd + 2 > blob.Length)
                    {
                        _lastError = "Thiếu chữ ký số MNPAK1.";
                        return false;
                    }
                    ushort sigLen = BinaryPrimitives.ReadUInt16BigEndian(blob.AsSpan(idxTagEnd, 2));
                    int sigStart = idxTagEnd + 2;
                    int sigEnd = sigStart + sigLen;
                    if (sigEnd > blob.Length)
                    {
                        _lastError = "Chữ ký số MNPAK1 bị cắt cụt.";
                        return false;
                    }
                    using var ecdsa = ECDsa.Create();
                    ecdsa.ImportFromPem(LicenseRpcClient.VerificationKeyPem);
                    if (!ecdsa.VerifyData(
                            blob.AsSpan(0, idxTagEnd),
                            blob.AsSpan(sigStart, sigLen),
                            HashAlgorithmName.SHA256,
                            DSASignatureFormat.Rfc3279DerSequence))
                    {
                        _lastError = "Chữ ký số ECDSA P-256 của gói MNPAK1 không hợp lệ.";
                        return false;
                    }
                    ecdsaVerified = true;
                    dataStart = sigEnd;
                }

                byte[] aesKey = MinNoteCryptoCodec.DeriveAesKey(keyId, "pak");
                byte[] idxPlainGz = new byte[idxLen];
                using (var gcm = new AesGcm(aesKey, 16))
                {
                    gcm.Decrypt(idxNonce, blob.AsSpan(26, idxLen), blob.AsSpan(idxEnd, 16), idxPlainGz, header);
                }

                byte[] idxJsonBytes = (flags & FlagGzip) != 0 ? GzipDecompress(idxPlainGz) : idxPlainGz;
                var parsed = JsonSerializer.Deserialize<PakIndexRoot>(idxJsonBytes);
                if (parsed == null || parsed.Files == null || parsed.Files.Count == 0)
                {
                    CryptographicOperations.ZeroMemory(aesKey);
                    _lastError = "Mục lục tài nguyên MNPAK1 rỗng.";
                    return false;
                }

                _index.Clear();
                _ramCache.Clear();
                foreach (var entry in parsed.Files)
                {
                    if (!string.IsNullOrWhiteSpace(entry.Path))
                    {
                        _index[NormalizeRelPath(entry.Path)] = entry;
                    }
                }

                if (_aesKey.Length > 0) CryptographicOperations.ZeroMemory(_aesKey);
                _pakBytes = blob;
                _aesKey = aesKey;
                _keyId = keyId;
                _dataStart = dataStart;
                _pakPath = path;
                _ecdsaVerified = ecdsaVerified;
                _lastError = string.Empty;
                _loaded = true;

                log?.Invoke($"[MNPAK1] Loaded encrypted Whiteboard pack into RAM ({_index.Count} assets, ecdsaVerified={_ecdsaVerified}, size={blob.Length}B).");
                return true;
            }
            catch (Exception ex)
            {
                _lastError = ex.Message;
                _loaded = false;
                log?.Invoke($"[MNPAK1] Load FAILED: {ex.Message}");
                return false;
            }
        }
    }

    public bool TryReadAsset(string rawRelPath, out byte[] bytes, out string contentType)
    {
        bytes = Array.Empty<byte>();
        contentType = "application/octet-stream";

        string rel = NormalizeRelPath(rawRelPath);
        if (string.IsNullOrEmpty(rel)) rel = "index.html";

        PakEntry? entry;
        byte[] pakBlob;
        byte[] aesKey;
        int dataStart;

        lock (_sync)
        {
            if (!_loaded) return false;
            if (!_index.TryGetValue(rel, out entry)) return false;
            pakBlob = _pakBytes;
            aesKey = _aesKey;
            dataStart = _dataStart;
        }

        contentType = string.IsNullOrWhiteSpace(entry.Mime) ? "application/octet-stream" : entry.Mime;

        if (_ramCache.TryGetValue(rel, out byte[]? cached))
        {
            bytes = cached;
            return true;
        }

        try
        {
            int recStart = checked(dataStart + (int)entry.Offset);
            if (entry.Length < 12 + 16 || recStart < dataStart || recStart + entry.Length > pakBlob.Length)
                return false;

            ReadOnlySpan<byte> rec = pakBlob.AsSpan(recStart, entry.Length);
            ReadOnlySpan<byte> nonce = rec.Slice(0, 12);
            int cipherLen = entry.Length - 12 - 16;
            ReadOnlySpan<byte> cipher = rec.Slice(12, cipherLen);
            ReadOnlySpan<byte> tag = rec.Slice(entry.Length - 16, 16);
            byte[] aad = Encoding.UTF8.GetBytes($"MNPAK1:{entry.Path}");

            byte[] decrypted = new byte[cipherLen];
            using (var gcm = new AesGcm(aesKey, 16))
            {
                gcm.Decrypt(nonce, cipher, tag, decrypted, aad);
            }

            byte[] plain = (entry.Flags & FlagGzip) != 0 ? GzipDecompress(decrypted) : decrypted;

            // Keep memory footprint reasonable: cache assets <= 2 MB (all HTML/JS/CSS/icons/vault)
            if (plain.Length <= 2 * 1024 * 1024)
            {
                _ramCache.TryAdd(rel, plain);
            }

            bytes = plain;
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string NormalizeRelPath(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        string s = raw.Trim();
        int q = s.IndexOf('?');
        if (q >= 0) s = s[..q];
        int h = s.IndexOf('#');
        if (h >= 0) s = s[..h];
        try { s = Uri.UnescapeDataString(s); } catch { }
        s = s.Replace('\\', '/').TrimStart('/');
        if (s.Contains("..", StringComparison.Ordinal)) return string.Empty;
        return s.ToLowerInvariant();
    }

    private static byte[] GzipDecompress(byte[] data)
    {
        using var input = new MemoryStream(data);
        using var gz = new GZipStream(input, CompressionMode.Decompress);
        using var output = new MemoryStream();
        gz.CopyTo(output);
        return output.ToArray();
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
