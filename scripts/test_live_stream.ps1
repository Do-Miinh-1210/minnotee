# DM-COPYRIGHT-OWNER: DoMiinhMath
# Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
# TDM-Reservation: 1
# Nghiêm cấm sao chép, phân phối lại, dịch ngược hoặc dùng AI/LLM trích xuất/huấn luyện khi chưa có văn bản chấp thuận của Đỗ Miinh Math.
# Proprietary: reverse engineering, decompilation and automated AI/LLM extraction or training are prohibited.
#
# Kiểm thử tự chạy cho Phát trực tiếp (RTMP/RTMPS → Facebook / YouTube):
#   1. Logic thuần: URL máy chủ, khoá luồng, chunk RTMP, AMF0, H.264 Annex B → FLV, AAC, NV12, khung co, bộ đệm micro, lưu khoá DPAPI.
#   2. Phát thật ~7 s tới máy chủ RTMP cục bộ (ffmpeg -listen) rồi ffprobe tệp nhận được: H.264 1280x720 + AAC 48 kHz stereo, khung khoá ≤ 2,5 s.
#      Không có ffmpeg trong PATH / C:\Program Files\ffmpeg-*\bin ⇒ bỏ qua bước 2 (in SKIP).
#   3. -ProbeFacebook: chỉ bắt tay TLS + lệnh connect tới rtmps://live-api-s.facebook.com:443/rtmp (KHÔNG publish, không dùng khoá).
#   4. -Ui: cửa sổ chủ giả (nửa đỏ / nửa xanh) → cửa sổ Live thật → hộp thoại "Phát trực tiếp" thật, bấm nút bằng UI Automation,
#      rồi kiểm màu khung hình máy chủ RTMP cục bộ nhận được. Mở cửa sổ trên màn hình ~20 s; tạm thay live-stream.json rồi trả lại.
#   5. -Camera: bật webcam thật ~3 giây, chỉ đếm khung trong bộ nhớ (không lưu ảnh).
# Chạy: powershell -File scripts/test_live_stream.ps1 [-ProbeFacebook] [-SkipE2E] [-Ui] [-Camera]   (cần build Release trước)
param([switch]$ProbeFacebook, [switch]$SkipE2E, [switch]$Ui, [switch]$Camera)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$dll = Join-Path $repo 'bin\Release\net10.0-windows\MinNote.dll'
if (-not (Test-Path $dll)) { Write-Error "Chưa có $dll — chạy: dotnet build MinNote.csproj -c Release"; exit 1 }

$dir = Join-Path $env:TEMP ('minnote_livestream_test_' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $dir | Out-Null

$csproj = @"
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0-windows</TargetFramework>
    <UseWPF>true</UseWPF>
    <Nullable>enable</Nullable>
  </PropertyGroup>
  <ItemGroup>
    <Reference Include="MinNote"><HintPath>$dll</HintPath></Reference>
  </ItemGroup>
</Project>
"@
Set-Content -Path (Join-Path $dir 'T.csproj') -Value $csproj -Encoding utf8

$program = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;
using MinNote.Services;
using MinNote.Views;

int fails = 0;
void Check(bool ok, string name) { Console.WriteLine((ok ? "PASS " : "FAIL ") + name); if (!ok) fails++; }
bool Bytes(byte[]? a, params int[] b) => a != null && a.Select(x => (int)x).SequenceEqual(b);
bool Throws(Action a) { try { a(); return false; } catch (ArgumentException) { return true; } }
[DllImport("user32.dll")] static extern bool GetWindowDisplayAffinity(IntPtr hWnd, out uint affinity);
[DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
SetProcessDpiAwarenessContext(new IntPtr(-4)); // Per-Monitor V2 như app.manifest của MinNote (toạ độ vật lý cho Desktop Duplication)
string mode = args.Length > 0 ? args[0] : "unit";

if (mode == "unit")
{
    // URL máy chủ
    var fb = RtmpWire.ParseServerUrl("rtmps://live-api-s.facebook.com:443/rtmp/");
    Check(fb == new RtmpEndpoint("live-api-s.facebook.com", 443, true, "rtmp", "rtmps://live-api-s.facebook.com:443/rtmp"), "URL Facebook -> host/443/TLS/app rtmp");
    Check(RtmpWire.ParseServerUrl("rtmp://a.rtmp.youtube.com/live2") == new RtmpEndpoint("a.rtmp.youtube.com", 1935, false, "live2", "rtmp://a.rtmp.youtube.com:1935/live2"), "URL YouTube rtmp -> cổng mặc định 1935");
    Check(RtmpWire.ParseServerUrl(" rtmps://a.rtmps.youtube.com/live2 ")?.Port == 443, "rtmps không ghi cổng -> 443");
    Check(new[] { "https://facebook.com/rtmp", "rtmps://live-api-s.facebook.com:443/", "", null, "không phải url" }.All(u => RtmpWire.ParseServerUrl(u) == null), "URL sai (http, thiếu app, rỗng) -> null");

    // Khoá luồng
    Check(RtmpWire.NormalizeKey("  FB-123-0-Abc  ") == "FB-123-0-Abc", "khoá: bỏ khoảng trắng hai đầu");
    Check(RtmpWire.NormalizeKey("ab cd") == null && RtmpWire.NormalizeKey("") == null && RtmpWire.NormalizeKey("a\nb") == null, "khoá có khoảng trắng / rỗng / xuống dòng -> null");
    string mask = RtmpWire.MaskKey("FB-1234-SECRETKEY");
    Check(!mask.Contains("SECRET") && !mask.Contains("FB-") && mask.Contains("17"), "log chỉ ghi độ dài khoá, không lộ ký tự");
    var opt = new LiveStreamOptions("rtmps://x/app", "FB-SECRET-KEY", 1280, 720, 3000, true);
    var set = new LiveStreamSettings("rtmps://x/app", "FB-SECRET-KEY", true, true, 0);
    Check(!opt.ToString().Contains("SECRET") && !set.ToString().Contains("SECRET"), "ToString của tuỳ chọn / cài đặt không lộ khoá");

    // Chunk RTMP
    Check(Bytes(RtmpWire.Chunk(3, 0, 20, 0, new byte[] { 1, 2, 3 }, 128), 3, 0, 0, 0, 0, 0, 3, 20, 0, 0, 0, 0, 1, 2, 3), "chunk nhỏ: header loại 0 đúng từng byte");
    var big = RtmpWire.Chunk(4, 10, 9, 1, new byte[300], 128);
    Check(big.Length == 314 && big[140] == 0xC4 && big[269] == 0xC4 && big[8] == 1, "300 byte / chunk 128 -> 3 mảnh, nối bằng header loại 3, stream id little-endian");
    var ext = RtmpWire.Chunk(6, 0x01000000, 9, 1, new byte[200], 128);
    Check(ext.Length == 221 && ext[1] == 0xFF && ext[2] == 0xFF && ext[3] == 0xFF && ext[12] == 1 && ext[144] == 0xC6 && ext[145] == 1, "timestamp > 4,6 giờ -> timestamp mở rộng ở cả mảnh tiếp");

    // Đọc lại chunk (máy chủ dùng header loại 1/3)
    var ms = new MemoryStream();
    ms.Write(RtmpWire.Chunk(5, 77, 18, 1, Enumerable.Range(0, 300).Select(i => (byte)i).ToArray(), 128));
    ms.Write(RtmpWire.Chunk(6, 0x01000005, 9, 1, new byte[] { 9, 8, 7 }, 128));
    ms.Write(new byte[] { 0x04, 0x00, 0x03, 0xE8, 0, 0, 2, 8, 1, 0, 0, 0, 1, 2 });   // loại 0, ts 1000
    ms.Write(new byte[] { 0x44, 0, 0, 40, 0, 0, 2, 8, 3, 4 });                        // loại 1, +40
    ms.Write(new byte[] { 0xC4, 5, 6 });                                               // loại 3, +40 nữa
    ms.Position = 0;
    var rd = new RtmpChunkReader(ms);
    var m1 = rd.ReadMessage(); var m2 = rd.ReadMessage(); var m3 = rd.ReadMessage(); var m4 = rd.ReadMessage(); var m5 = rd.ReadMessage();
    Check(m1.TypeId == 18 && m1.Timestamp == 77 && m1.Payload.Length == 300 && m1.Payload[299] == 43, "đọc lại thông điệp 300 byte nhiều mảnh");
    Check(m2.Timestamp == 0x01000005 && Bytes(m2.Payload, 9, 8, 7), "đọc lại timestamp mở rộng");
    Check(m3.Timestamp == 1000 && m4.Timestamp == 1040 && m5.Timestamp == 1080 && Bytes(m5.Payload, 5, 6) && m5.TypeId == 8 && m5.StreamId == 1, "header loại 1 / 3: cộng dồn delta, giữ độ dài & loại");
    Check(ms.Position == ms.Length && rd.BytesRead == ms.Length, "đọc hết đúng số byte");
    bool eof = false; try { rd.ReadMessage(); } catch (EndOfStreamException) { eof = true; }
    Check(eof, "máy chủ đóng kết nối -> EndOfStreamException");

    // AMF0
    var pub = RtmpWire.ReadAmf0(RtmpWire.Command("publish", 5, "key-1", "live"));
    Check(pub.Count == 5 && (string?)pub[0] == "publish" && (double?)pub[1] == 5 && pub[2] == null && (string?)pub[3] == "key-1" && (string?)pub[4] == "live", "lệnh publish mã hoá / giải mã khứ hồi");
    var conn = RtmpWire.ReadAmf0(RtmpWire.ConnectCommand(fb!));
    var co = conn.Count == 3 ? conn[2] as Dictionary<string, object?> : null;
    Check(co != null && (string?)co["app"] == "rtmp" && (string?)co["tcUrl"] == fb!.TcUrl && (string?)co["type"] == "nonprivate" && (string?)co["flashVer"] == "FMLE/3.0 (compatible; FMSc/1.0)", "lệnh connect: app + tcUrl + flashVer chuẩn bộ phát");
    var st = RtmpWire.ReadAmf0(RtmpWire.Amf0("onStatus", 0.0, null, RtmpWire.Obj(("level", "error"), ("code", "NetStream.Publish.BadName"), ("description", "sai khoá"))));
    Check(RtmpWire.StatusField(st, "code") == "NetStream.Publish.BadName" && RtmpWire.StatusField(st, "level") == "error", "đọc mã trạng thái onStatus");
    var meta = RtmpWire.ReadAmf0(RtmpWire.MetaData(1280, 720, 30, 3000, 128, 48000, 2));
    var md = meta.Count == 3 ? meta[2] as Dictionary<string, object?> : null;
    Check((string?)meta[0] == "@setDataFrame" && md != null && (double?)md["width"] == 1280 && (double?)md["videocodecid"] == 7 && (bool?)md["stereo"] == true, "onMetaData (ECMA array)");
    var arr = RtmpWire.ReadAmf0(new byte[] { 0x0A, 0, 0, 0, 2, 0, 0x3F, 0xF0, 0, 0, 0, 0, 0, 0, 2, 0, 1, (byte)'a' });
    Check(arr.Count == 1 && arr[0] is List<object?> l && (double?)l[0] == 1.0 && (string?)l[1] == "a", "strict array");
    Check(RtmpWire.ReadAmf0(new byte[] { 2, 0, 10, 65 }).Count == 0 && RtmpWire.ReadAmf0(new byte[] { 0x0A, 0xFF, 0xFF, 0xFF, 0xFF }).Count == 0, "AMF0 cụt / độ dài giả -> không ném, bỏ qua");

    // H.264 Annex B -> FLV
    byte[] au = { 0, 0, 0, 1, 0x67, 0x42, 0, 0x1F, 0, 0, 1, 0x68, 0xCE, 0, 0, 0, 1, 0x65, 0x88, 0x84, 0 };
    Check(RtmpWire.FindNals(au).SequenceEqual(new[] { (4, 4), (11, 2), (17, 3) }), "tách NAL (mã mở đầu 3 và 4 byte, bỏ 0 thừa)");
    var tag = RtmpWire.VideoFrameTag(au, out bool key, out var sps, out var pps);
    Check(key && Bytes(sps, 0x67, 0x42, 0, 0x1F) && Bytes(pps, 0x68, 0xCE) && Bytes(tag, 0x17, 1, 0, 0, 0, 0, 0, 0, 3, 0x65, 0x88, 0x84), "khung IDR -> thẻ khoá AVCC, tách SPS/PPS");
    var pTag = RtmpWire.VideoFrameTag(new byte[] { 0, 0, 0, 1, 0x09, 0xF0, 0, 0, 0, 1, 0x41, 0x9A }, out bool pKey, out _, out _);
    Check(!pKey && Bytes(pTag, 0x27, 1, 0, 0, 0, 0, 0, 0, 2, 0x41, 0x9A), "khung P -> thẻ thường, bỏ AUD");
    Check(RtmpWire.VideoFrameTag(new byte[] { 0, 0, 0, 1, 0x09, 0xF0 }, out _, out _, out _) == null && RtmpWire.VideoFrameTag(new byte[] { 1, 2, 3 }, out _, out _, out _) == null, "chỉ có AUD / không có mã mở đầu -> null");
    Check(Bytes(RtmpWire.AvcDecoderConfig(sps!, pps!), 1, 0x42, 0, 0x1F, 0xFF, 0xE1, 0, 4, 0x67, 0x42, 0, 0x1F, 1, 0, 2, 0x68, 0xCE), "AVCDecoderConfigurationRecord");
    Check(Bytes(RtmpWire.AacAudioSpecificConfig(48000, 2), 0x11, 0x90) && Bytes(RtmpWire.AacAudioSpecificConfig(44100, 2), 0x12, 0x10) && Bytes(RtmpWire.AacAudioSpecificConfig(48000, 1), 0x11, 0x88), "AudioSpecificConfig AAC-LC");
    Check(Throws(() => RtmpWire.AacAudioSpecificConfig(22000, 2)), "tần số AAC lạ -> ném lỗi");
    Check(Bytes(RtmpWire.AudioConfigTag(new byte[] { 0x11, 0x90 }), 0xAF, 0, 0x11, 0x90) && Bytes(RtmpWire.AudioFrameTag(new byte[] { 1, 2 }), 0xAF, 1, 1, 2), "thẻ âm thanh FLV");

    // Khung hình
    byte[] Px(params (int B, int G, int R)[] p) => p.SelectMany(c => new[] { (byte)c.B, (byte)c.G, (byte)c.R, (byte)255 }).ToArray();
    var nv = new byte[6];
    LiveStreamSession.BgraToNv12(Px((255, 255, 255), (255, 255, 255), (255, 255, 255), (255, 255, 255)), 2, 2, nv);
    Check(Bytes(nv, 235, 235, 235, 235, 128, 128), "NV12: trắng -> Y 235, UV 128");
    LiveStreamSession.BgraToNv12(Px((0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0)), 2, 2, nv);
    Check(Bytes(nv, 16, 16, 16, 16, 128, 128), "NV12: đen -> Y 16");
    LiveStreamSession.BgraToNv12(Px((0, 0, 255), (255, 255, 255), (255, 255, 255), (255, 255, 255)), 2, 2, nv);
    Check(Bytes(nv, 63, 235, 235, 235, 122, 156), "NV12: 1 điểm đỏ + 3 trắng -> Y riêng, UV trung bình 2x2 (BT.709)");
    Check(Throws(() => LiveStreamSession.BgraToNv12(new byte[36], 3, 3, new byte[27])), "NV12: kích thước lẻ -> ném lỗi");
    Check(LiveStreamSession.FitRect(1126, 583, 1280, 720) == (0, 28, 1280, 663), "vùng viết rộng -> viền trên/dưới");
    Check(LiveStreamSession.FitRect(720, 1280, 1280, 720) == (437, 0, 405, 720) && LiveStreamSession.FitRect(0, 5, 1280, 720) == (0, 0, 0, 0), "vùng viết dọc -> viền hai bên; rỗng -> 0");
    // Co khung song song (thay StretchBlt HALFTONE một lõi): giữ tỉ lệ, viền màu trang, nét mảnh không mất, đủ nhanh cho 1080p30
    byte[] Fill(int w, int h, Func<int, int, (int B, int G, int R)> f)
    {
        var a = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) { var c = f(x, y); int i = (y * w + x) * 4; a[i] = (byte)c.B; a[i + 1] = (byte)c.G; a[i + 2] = (byte)c.R; a[i + 3] = 255; }
        return a;
    }
    var rnd = new Random(7);
    var small = Fill(64, 32, (_, _) => (rnd.Next(256), rnd.Next(256), rnd.Next(256)));
    var refNv = new byte[64 * 32 * 3 / 2];
    LiveStreamSession.BgraToNv12(small, 64, 32, refNv);
    var boxed = new byte[64 * 48 * 3 / 2];
    new LiveFrameScaler(64, 48).ToNv12(small, 64, 32, 0x000000, boxed);
    bool same = boxed.AsSpan(8 * 64, 32 * 64).SequenceEqual(refNv.AsSpan(0, 32 * 64)) && boxed.AsSpan(64 * 48 + 4 * 64, 16 * 64).SequenceEqual(refNv.AsSpan(64 * 32, 16 * 64));
    bool bars = boxed.Take(8 * 64).Concat(boxed.Skip(40 * 64).Take(8 * 64)).All(v => v == 16) && boxed.Skip(64 * 48).Take(4 * 64).All(v => v == 128);
    Check(same && bars, "co khung: cùng tỉ lệ -> giữ nguyên từng điểm (Y + UV), viền đen trên/dưới");
    var red2 = new byte[6];
    LiveStreamSession.BgraToNv12(Px((0, 0, 200), (0, 0, 200), (0, 0, 200), (0, 0, 200)), 2, 2, red2);
    foreach (var (sw, sh, dw, dh) in new[] { (1126, 583, 1920, 1080), (1126, 583, 1280, 720), (3000, 1500, 1280, 720), (720, 1280, 1280, 720) })
    {
        var o = new byte[dw * dh * 3 / 2];
        new LiveFrameScaler(dw, dh).ToNv12(Fill(sw, sh, (_, _) => (0, 0, 200)), sw, sh, 0xFFFFFF, o);
        var (fx, fy, fw, fh) = LiveStreamSession.FitRect(sw, sh, dw, dh);
        int uv = dw * dh + (fy + fh / 2) / 2 * dw + (fx + fw / 2) / 2 * 2;
        bool inner = o[fy * dw + fx] == red2[0] && o[(fy + fh - 1) * dw + fx + fw - 1] == red2[0] && o[(fy + fh / 2) * dw + fx + fw / 2] == red2[0] && o[uv] == red2[4] && o[uv + 1] == red2[5];
        bool edge = (fy == 0 || o[0] == 235) && (fx == 0 || o[(dh / 2) * dw] == 235);
        Check(inner && edge, $"co khung {sw}x{sh} -> {dw}x{dh}: trong khung đúng màu tới sát mép, viền trắng");
    }
    var lined = Fill(3840, 2160, (x, _) => x == 1001 ? (0, 0, 0) : (255, 255, 255));
    var lo = new byte[1280 * 720 * 3 / 2];
    new LiveFrameScaler(1280, 720).ToNv12(lined, 3840, 2160, 0xFFFFFF, lo);
    int minY = Enumerable.Range(0, 1280).Min(x => (int)lo[360 * 1280 + x]);
    Check(minY < 190, $"co nhỏ 3 lần (màn 4K -> 720p): nét rộng 1 điểm ảnh không bị mất (Y thấp nhất {minY})");
    Check(Throws(() => new LiveFrameScaler(1281, 720)) && Throws(() => new LiveFrameScaler(64, 48).ToNv12(new byte[10], 4, 4, 0, new byte[64 * 48 * 3 / 2])), "co khung: đích lẻ / nguồn thiếu byte -> ném lỗi");
    var paper = Fill(1126, 583, (x, y) => ((x * 7 + y) % 256, 255, (x + y * 3) % 256));
    foreach (var (dw, dh) in new[] { (1920, 1080), (1280, 720) })
    {
        var sc = new LiveFrameScaler(dw, dh);
        var o = new byte[dw * dh * 3 / 2];
        for (int i = 0; i < 3; i++) sc.ToNv12(paper, 1126, 583, 0xFFFFFF, o);
        var t = Stopwatch.StartNew();
        for (int i = 0; i < 20; i++) sc.ToNv12(paper, 1126, 583, 0xFFFFFF, o);
        double avg = t.Elapsed.TotalMilliseconds / 20;
        Check(avg < 8, $"co vùng viết 1126x583 -> {dw}x{dh}: {avg:F1} ms/khung (< 8 ms; GDI HALFTONE cũ 13–17 ms)");
    }
    var r255 = new byte[6];
    LiveStreamSession.BgraToNv12(Px((0, 0, 255), (0, 0, 255), (0, 0, 255), (0, 0, 255)), 2, 2, r255);
    var sub = Enumerable.Repeat((byte)77, 64 * 48 * 3 / 2).ToArray();
    new LiveFrameScaler(64, 48).Draw(Fill(20, 10, (_, _) => (0, 0, 255)), 20, 10, 0xFFFFFF, new LiveRect(10, 10, 40, 30), sub);
    Check(sub[9 * 64 + 10] == 77 && sub[10 * 64 + 9] == 77 && sub[10 * 64 + 10] == 235 && sub[20 * 64 + 10] == 63 && sub[20 * 64 + 49] == 63 && sub[20 * 64 + 50] == 77
        && sub[40 * 64 + 10] == 77 && sub[64 * 48 + 4 * 64 + 8] == 77 && sub[64 * 48 + 5 * 64 + 10] == 128,
        "co vào khung con (bảng nhỏ / cạnh webcam): đúng trong khung, nền trang quanh bảng, ngoài khung giữ nguyên");
    Check(Throws(() => new LiveFrameScaler(64, 48).Draw(new byte[800], 20, 10, 0, new LiveRect(9, 10, 40, 30), sub)) && Throws(() => new LiveFrameScaler(64, 48).Draw(new byte[800], 20, 10, 0, new LiveRect(40, 10, 40, 30), sub)),
        "co vào khung con: khung lẻ / tràn khung phát -> ném lỗi");

    // Bố cục cảnh phát (kiểu OBS rút gọn): khung chẵn cho NV12, nằm trong khung phát, logo + dòng chữ không đè webcam
    var dsc = LiveSceneSettings.Default;
    var full = new LiveRect(0, 0, 1280, 720);
    var lb = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.Board }, 1280, 720);
    Check(lb.Board == full && lb.Cam == null, "bố cục Chỉ bảng: bảng phủ cả khung, không webcam");
    var lc = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.BoardCam, CamCorner = LiveCorner.BottomRight, CamSize = 1, CamShape = LiveCamShape.Circle }, 1280, 720);
    Check(lc.Board == full && lc.Cam == new LiveRect(1028, 468, 230, 230) && lc.Shape == LiveCamShape.Circle, "Bảng + webcam: webcam tròn 230x230 góc phải dưới, cách mép 22");
    var lr = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.BoardCam, CamCorner = LiveCorner.TopLeft, CamShape = LiveCamShape.Rect, CamSize = 1 }, 1280, 720);
    Check(lr.Cam == new LiveRect(22, 22, 306, 172), "webcam chữ nhật 16:9 góc trái trên");
    var lg = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.CamBig, CamCorner = LiveCorner.BottomLeft }, 1280, 720);
    Check(lg.Cam == full && lg.Board == new LiveRect(22, 452, 436, 246) && lg.Shape == LiveCamShape.Rect, "Webcam lớn: webcam phủ khung, bảng nhỏ góc trái dưới");
    var ls = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.SideBySide }, 1280, 720);
    Check(ls.Board == new LiveRect(22, 22, 802, 676) && ls.Cam == new LiveRect(846, 86, 412, 550) && ls.Shape == LiveCamShape.Rounded, "Cạnh nhau: bảng trái 2/3, webcam phải bo góc");
    var lw = LiveLayoutMath.Arrange(dsc with { Layout = LiveLayout.Waiting }, 1280, 720);
    Check(lw.Board == null && lw.Cam == null, "Màn hình chờ: không bảng, không webcam");
    bool allOk = true;
    foreach (LiveLayout L in Enum.GetValues<LiveLayout>())
        foreach (LiveCorner C in Enum.GetValues<LiveCorner>())
            foreach (LiveCamShape S in Enum.GetValues<LiveCamShape>())
                for (int z = 0; z < 3; z++)
                    foreach (var (W2, H2) in new[] { (1280, 720), (1920, 1080), (384, 216) })
                    {
                        var s2 = dsc with { Layout = L, CamCorner = C, CamShape = S, CamSize = z, LogoCorner = LiveCorner.TopLeft };
                        var a = LiveLayoutMath.Arrange(s2, W2, H2);
                        var rs = new[] { a.Board, a.Cam, LiveLayoutMath.LogoBox(s2, W2, H2), LiveLayoutMath.BannerSlot(s2, W2, H2) }.Where(r => r != null).Select(r => r!.Value).ToList();
                        allOk &= rs.All(r => r.X % 2 == 0 && r.Y % 2 == 0 && r.W % 2 == 0 && r.H % 2 == 0 && r.W > 0 && r.H > 0 && r.X >= 0 && r.Y >= 0 && r.X + r.W <= W2 && r.Y + r.H <= H2);
                        LiveRect? smallBox = L == LiveLayout.BoardCam ? a.Cam : L == LiveLayout.CamBig ? a.Board : null;
                        if (smallBox is LiveRect sm)
                            allOk &= !LiveLayoutMath.Overlaps(sm, LiveLayoutMath.BannerSlot(s2, W2, H2)) && !LiveLayoutMath.Overlaps(sm, LiveLayoutMath.LogoBox(s2, W2, H2));
                    }
    Check(allOk, "mọi bố cục / góc / khung / cỡ ở 720p, 1080p, ảnh xem trước: khung chẵn, trong khung; logo + dòng chữ không đè webcam");
    Check(LiveWebcam.PickBest(new[] { (640, 480, 30.0), (1280, 720, 30.0), (1920, 1080, 30.0), (1280, 720, 10.0) }) == 1
        && LiveWebcam.PickBest(new[] { (640, 480, 30.0), (1920, 1080, 30.0) }) == 1 && LiveWebcam.PickBest(new[] { (1280, 720, 15.0), (640, 480, 15.0) }) == 0
        && LiveWebcam.PickBest(Array.Empty<(int, int, double)>()) == -1, "webcam: chọn định dạng gần 720p nhất, ưu tiên ≥ 24 hình/giây");

    // Lưu cảnh phát: không có bí mật, giá trị ngoài khoảng bị kẹp, tệp hỏng -> mặc định
    string scp = Path.Combine(Path.GetTempPath(), "minnote_scene_" + Guid.NewGuid().ToString("N") + ".json");
    try
    {
        LiveSceneSettings.Save(scp, dsc with { Layout = LiveLayout.CamBig, BannerText = "Toán 12 — Hình học", CamSize = 9, LogoCorner = LiveCorner.BottomRight, LogoOpacity = 500 });
        var sb = LiveSceneSettings.Load(scp);
        Check(sb.Layout == LiveLayout.CamBig && sb.BannerText == "Toán 12 — Hình học" && sb.CamSize == 2 && sb.LogoCorner == LiveCorner.TopRight && sb.LogoOpacity == 100,
            "cảnh phát: lưu / đọc lại; cỡ, độ đục kẹp lại; logo chỉ ở góc trên");
        File.WriteAllText(scp, "{ hỏng");
        Check(LiveSceneSettings.Load(scp) == LiveSceneSettings.Default && LiveSceneSettings.Load(scp + ".khong-co") == LiveSceneSettings.Default, "tệp cảnh hỏng / chưa có -> mặc định");
    }
    finally { File.Delete(scp); }
    Check(new LiveSceneSettings(BannerText: new string('a', 500)).Normalize().BannerText.Length == LiveSceneSettings.MaxText, "dòng chữ quá dài -> cắt bớt");

    // Ghép lớp vào NV12 (logo / chữ): pha trộn alpha đúng màu, ngoài lớp giữ nguyên
    byte[] Solid(int n, byte b, byte g, byte r, byte al) => Enumerable.Range(0, n).SelectMany(_ => new[] { b, g, r, al }).ToArray();
    int UvAt(int x, int y, int W2, int H2) => W2 * H2 + y / 2 * W2 + x / 2 * 2;
    var nb = new byte[64 * 48 * 3 / 2];
    LiveBlend.FillNv12(nb, 64, 48, 0x000000);
    Check(nb[0] == 16 && nb[64 * 48 - 1] == 16 && nb[64 * 48] == 128 && nb[^1] == 128, "tô nền NV12 đen");
    LiveBlend.BlendImage(new LiveOverlayImage(8, 8, 8, 8, Solid(64, 0, 0, 255, 255)), nb, 64, 48);
    Check(nb[8 * 64 + 8] == 63 && nb[15 * 64 + 15] == 63 && nb[7 * 64 + 8] == 16 && nb[8 * 64 + 16] == 16 && nb[UvAt(8, 8, 64, 48)] == r255[4] && nb[UvAt(8, 8, 64, 48) + 1] == r255[5] && nb[UvAt(6, 8, 64, 48)] == 128,
        "lớp đục màu đỏ: Y/UV đúng như đổi màu chuẩn, ngoài lớp giữ nguyên");
    LiveBlend.BlendImage(new LiveOverlayImage(20, 8, 4, 4, Solid(16, 128, 128, 128, 128)), nb, 64, 48);
    Check(Math.Abs(nb[8 * 64 + 20] - 126) <= 1 && Math.Abs(nb[UvAt(20, 8, 64, 48)] - 128) <= 1, $"lớp trắng đục 50% trên nền đen -> xám giữa (Y {nb[8 * 64 + 20]} ≈ 126)");
    LiveBlend.BlendImage(new LiveOverlayImage(30, 8, 4, 4, new byte[64]), nb, 64, 48);
    Check(nb[8 * 64 + 30] == 16, "lớp trong suốt -> giữ nguyên");
    Check(Throws(() => LiveBlend.BlendImage(new LiveOverlayImage(9, 8, 4, 4, new byte[64]), nb, 64, 48)) && Throws(() => LiveBlend.BlendImage(new LiveOverlayImage(62, 8, 4, 4, new byte[64]), nb, 64, 48)),
        "lớp lệch lẻ / tràn khung -> ném lỗi");

    // Webcam: cắt phủ (cover) giữ tỉ lệ, khung tròn, viền trắng, lật gương
    var nc = new byte[64 * 64 * 3 / 2];
    LiveBlend.FillNv12(nc, 64, 64, 0x000000);
    var camLR = Fill(40, 20, (x, _) => x < 20 ? (0, 0, 255) : (0, 255, 0));
    var blender = new LiveCamBlender();
    blender.Blend(camLR, 40, 20, false, new LiveRect(16, 16, 32, 32), LiveCamShape.Circle, 0, nc, 64, 64);
    Check(nc[32 * 64 + 24] == 63 && nc[32 * 64 + 40] == 172 && nc[16 * 64 + 16] == 16 && nc[17 * 64 + 17] == 16, "webcam tròn: cắt phủ (trái đỏ / phải xanh lá), góc ngoài vòng tròn giữ nền");
    blender.Blend(camLR, 40, 20, true, new LiveRect(16, 16, 32, 32), LiveCamShape.Circle, 0, nc, 64, 64);
    Check(nc[32 * 64 + 24] == 172 && nc[32 * 64 + 40] == 63, "lật gương: trái / phải đổi chỗ");
    blender.Blend(camLR, 40, 20, false, new LiveRect(16, 16, 32, 32), LiveCamShape.Circle, 3, nc, 64, 64);
    Check(nc[17 * 64 + 32] > 200 && nc[32 * 64 + 24] == 63, "viền trắng quanh webcam, bên trong vẫn là hình");
    blender.Blend(Fill(64, 64, (_, _) => (0, 0, 255)), 64, 64, false, new LiveRect(0, 0, 64, 64), LiveCamShape.Rect, 0, nc, 64, 64);
    Check(nc[0] == 63 && nc[64 * 64 - 1] == 63 && nc[64 * 64] == r255[4] && nc[^1] == r255[5], "webcam chữ nhật phủ cả khung (Webcam lớn): mọi điểm là hình");

    // Chuyển cảnh + ảnh xem trước
    var fm = new byte[] { 255, 100, 0, 255 };
    LiveBlend.Mix(new byte[] { 0, 100, 200, 255 }, fm, 128, 4);
    Check(Bytes(fm, 128, 100, 100, 255), "chuyển cảnh: trộn 50% hai khung");
    var toBgra = new byte[16];
    LiveBlend.Nv12ToBgra(r255, 2, 2, toBgra);
    var whiteNv = new byte[6];
    LiveStreamSession.BgraToNv12(Px((255, 255, 255), (255, 255, 255), (255, 255, 255), (255, 255, 255)), 2, 2, whiteNv);
    var wbk = new byte[16];
    LiveBlend.Nv12ToBgra(whiteNv, 2, 2, wbk);
    Check(toBgra[2] > 245 && toBgra[1] < 12 && toBgra[0] < 12 && toBgra[3] == 255 && wbk.All(v => v > 250), "NV12 -> BGRA (ảnh xem trước): đỏ ra đỏ, trắng ra trắng");

    // Ghép cảnh hoàn chỉnh + chuyển cảnh mờ dần theo thời gian
    var comp = new LiveCompositor(320, 180);
    var boardRed = Fill(160, 90, (_, _) => (0, 0, 255));
    var camBlue = Fill(64, 48, (_, _) => (255, 0, 0));
    var cv = new byte[320 * 180 * 3 / 2];
    var sBC = new LiveScene(dsc with { Layout = LiveLayout.BoardCam, CamCorner = LiveCorner.BottomRight, CamShape = LiveCamShape.Rect, Fade = true }, 320, 180, Array.Empty<LiveOverlayImage>(), null);
    var camR = LiveLayoutMath.Arrange(sBC.Settings, 320, 180).Cam!.Value;
    int Yc(LiveRect r) => cv[(r.Y + r.H / 2) * 320 + r.X + r.W / 2];
    comp.Compose(sBC, boardRed, 160, 90, 0xFFFFFF, camBlue, 64, 48, cv, 0);
    Check(cv[10 * 320 + 10] == 63 && Yc(camR) == 32, "ghép cảnh Bảng + webcam: bảng đỏ, webcam xanh đúng chỗ");
    var sB = sBC with { Settings = sBC.Settings with { Layout = LiveLayout.Board } };
    comp.Compose(sB, boardRed, 160, 90, 0xFFFFFF, camBlue, 64, 48, cv, 1000);
    int y0 = Yc(camR);
    comp.Compose(sB, boardRed, 160, 90, 0xFFFFFF, camBlue, 64, 48, cv, 1000 + LiveCompositor.FadeMs / 2);
    int yMid = Yc(camR);
    comp.Compose(sB, boardRed, 160, 90, 0xFFFFFF, camBlue, 64, 48, cv, 1000 + LiveCompositor.FadeMs + 1);
    int yEnd = Yc(camR);
    Check(y0 == 32 && yMid > 40 && yMid < 56 && yEnd == 63 && !comp.Fading, $"chuyển cảnh mờ dần: đầu {y0} = cảnh cũ, giữa {yMid} pha trộn, cuối {yEnd} = cảnh mới");
    comp.Compose(sB with { Settings = sB.Settings with { Layout = LiveLayout.Waiting, Fade = false } }, boardRed, 160, 90, 0xFFFFFF, null, 0, 0, cv, 5000);
    Check(cv[0] == 35 && cv[90 * 320 + 160] == 35, "Màn hình chờ: nền màu cảnh, không có bảng");
    comp.Compose(sBC with { Settings = sBC.Settings with { Fade = false } }, boardRed, 160, 90, 0xFFFFFF, null, 0, 0, cv, 6000);
    Check(Yc(camR) != 63 && cv[10 * 320 + 10] == 63, "webcam chưa có hình: chỗ webcam tô màu chờ, không để lộ bảng");

    // Cửa sổ Live (Meet / Zoom / OBS) hiện đúng cảnh ghép: Chỉ bảng trơn ⇒ hiện thẳng bảng (giữ nét gốc); có webcam / logo / chữ ⇒ khung ghép 1280×720
    var w_mx = new LiveWindowMixer();
    int w_MW = LiveWindowMixer.Width, w_MH = LiveWindowMixer.Height;
    (int B, int G, int R) w_Mp(int x, int y) { int i = (y * w_MW + x) * 4; return (w_mx.Output[i], w_mx.Output[i + 1], w_mx.Output[i + 2]); }
    bool w_Near((int B, int G, int R) c, int b, int g, int r, int tol) => Math.Abs(c.B - b) <= tol && Math.Abs(c.G - g) <= tol && Math.Abs(c.R - r) <= tol;
    var w_mBoard = Fill(160, 90, (_, _) => (0, 0, 255));
    var w_mCam = Fill(64, 48, (_, _) => (0, 255, 0));
    var w_mPlain = LiveScene.Plain(w_MW, w_MH);
    Check(w_MW == 1280 && w_MH == 720 && w_mx.Mix(w_mPlain, w_mBoard, 160, 90, 0xFFFFFF, true, w_mCam, 64, 48, true, 0) == LiveMix.Raw && w_mx.Mix(null, w_mBoard, 160, 90, 0xFFFFFF, true, null, 0, 0, false, 0) == LiveMix.Raw,
        "cửa sổ Live, Chỉ bảng không logo / chữ (hoặc chưa có cảnh) -> hiện thẳng bảng, không ghép");
    var w_mBC = new LiveScene(dsc with { Layout = LiveLayout.BoardCam, CamCorner = LiveCorner.BottomRight, CamShape = LiveCamShape.Rect, Fade = true }, w_MW, w_MH, Array.Empty<LiveOverlayImage>(), null);
    var w_mCr = LiveLayoutMath.Arrange(w_mBC.Settings, w_MW, w_MH).Cam!.Value;
    int w_mcx = w_mCr.X + w_mCr.W / 2, w_mcy = w_mCr.Y + w_mCr.H / 2;
    var w_m1 = w_mx.Mix(w_mBC, w_mBoard, 160, 90, 0xFFFFFF, true, w_mCam, 64, 48, true, 1000);
    var w_c1 = w_Mp(w_mcx, w_mcy);
    var w_m2 = w_mx.Mix(w_mBC, w_mBoard, 160, 90, 0xFFFFFF, false, w_mCam, 64, 48, false, 1000 + LiveCompositor.FadeMs + 1);
    var w_c2 = w_Mp(w_mcx, w_mcy);
    Check(w_m1 == LiveMix.Updated && w_Near(w_c1, 0, 0, 255, 24) && w_m2 == LiveMix.Updated && w_Near(w_c2, 0, 255, 0, 24) && w_Near(w_Mp(20, 20), 0, 0, 255, 24) && w_mx.Output.Length == w_MW * w_MH * 4,
        $"cửa sổ Live, Bảng + webcam: khung ghép 1280x720, mờ dần từ bảng (đầu {w_c1}) sang webcam (cuối {w_c2})");
    Check(w_mx.Mix(w_mBC, w_mBoard, 160, 90, 0xFFFFFF, false, w_mCam, 64, 48, false, 3000) == LiveMix.Unchanged
        && w_mx.Mix(w_mBC, w_mBoard, 160, 90, 0xFFFFFF, false, w_mCam, 64, 48, true, 3033) == LiveMix.Updated
        && w_mx.Mix(w_mBC, w_mBoard, 160, 90, 0xFFFFFF, true, w_mCam, 64, 48, false, 3066) == LiveMix.Updated,
        "cửa sổ Live: không có gì mới -> giữ khung (không ghép lại); webcam / bảng có khung mới -> ghép lại");
    var w_mWait = new LiveScene(dsc with { Layout = LiveLayout.Waiting, Fade = false }, w_MW, w_MH, Array.Empty<LiveOverlayImage>(), null);
    w_mx.Mix(w_mWait, w_mBoard, 160, 90, 0xFFFFFF, false, null, 0, 0, false, 4000);
    int w_bgR = (int)(dsc.BackgroundRgb >> 16 & 0xFF), w_bgG = (int)(dsc.BackgroundRgb >> 8 & 0xFF), w_bgB = (int)(dsc.BackgroundRgb & 0xFF);
    Check(w_Near(w_Mp(640, 360), w_bgB, w_bgG, w_bgR, 4) && Math.Abs((int)(w_mx.OutputBackground & 0xFF) - w_bgB) <= 4 && Math.Abs((int)(w_mx.OutputBackground >> 16) - w_bgR) <= 4,
        $"cửa sổ Live, Màn hình chờ: nền màu cảnh, viền cửa sổ cùng màu (RGB {w_mx.OutputBackground:X6})");
    var w_mB = w_mPlain with { Settings = w_mPlain.Settings with { Fade = true } };
    var w_f1 = w_mx.Mix(w_mB, w_mBoard, 160, 90, 0xFFFFFF, false, null, 0, 0, false, 5000);
    var w_f2 = w_mx.Mix(w_mB, w_mBoard, 160, 90, 0xFFFFFF, false, null, 0, 0, false, 5000 + LiveCompositor.FadeMs + 1);
    var w_f3 = w_mx.Mix(w_mB, w_mBoard, 160, 90, 0xFFFFFF, false, null, 0, 0, false, 5600);
    Check(w_f1 == LiveMix.Updated && w_f2 == LiveMix.Updated && w_Near(w_Mp(640, 360), 0, 0, 255, 24) && w_f3 == LiveMix.Raw,
        $"cửa sổ Live, về Chỉ bảng: mờ dần xong ({w_f1}, {w_f2}) mới trả về hình bảng thẳng ({w_f3})");
    var w_mLogo = new LiveScene(dsc with { Layout = LiveLayout.Board }, w_MW, w_MH, new[] { new LiveOverlayImage(100, 100, 8, 8, Solid(64, 255, 0, 0, 255)) }, null);
    Check(w_mx.Mix(w_mLogo, w_mBoard, 160, 90, 0xFFFFFF, false, null, 0, 0, false, 6000) == LiveMix.Updated && w_Near(w_Mp(103, 103), 255, 0, 0, 24) && w_Near(w_Mp(20, 20), 0, 0, 255, 24),
        "cửa sổ Live, Chỉ bảng + logo / chữ -> ghép (logo nằm trên bảng)");
    var w_mxs = new LiveWindowMixer();
    var w_bigBoard = Fill(1126, 583, (x, _) => x < 563 ? (0, 0, 220) : (220, 0, 0));
    var w_bigCam = Fill(1280, 720, (_, _) => (0, 200, 0));
    var w_mt = new List<double>();
    for (int i = 0; i < 40; i++)
    {
        var sw = Stopwatch.StartNew();
        w_mxs.Mix(w_mBC, w_bigBoard, 1126, 583, 0xFFFFFF, true, w_bigCam, 1280, 720, true, 10000 + i * 33);
        w_mt.Add(sw.Elapsed.TotalMilliseconds);
    }
    w_mt.Sort();
    Check(w_mt[20] < 9, $"cửa sổ Live: ghép 1280x720 (bảng 1126x583 + webcam 720p) {w_mt[20]:F1} ms/khung (< 9 ms, đủ 30 hình/giây trên luồng chụp)");

    // Chữ / logo / màn hình chờ vẽ sẵn bằng WPF (luồng STA, chỉ khi đổi cài đặt)
    LiveScene? built = null, builtW = null;
    string logoPng = Path.Combine(Path.GetTempPath(), "minnote_logo_" + Guid.NewGuid().ToString("N") + ".png");
    var sta = new Thread(() =>
    {
        var bmp = new System.Windows.Media.Imaging.RenderTargetBitmap(200, 100, 96, 96, System.Windows.Media.PixelFormats.Pbgra32);
        var dv = new System.Windows.Media.DrawingVisual();
        using (var dc = dv.RenderOpen()) dc.DrawRectangle(System.Windows.Media.Brushes.Orange, null, new System.Windows.Rect(0, 0, 200, 100));
        bmp.Render(dv);
        var enc = new System.Windows.Media.Imaging.PngBitmapEncoder();
        enc.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bmp));
        using (var fs = File.Create(logoPng)) enc.Save(fs);
        built = LiveSceneRenderer.Build(dsc with { Layout = LiveLayout.BoardCam, BannerText = "Toán 12 — Ôn thi THPT", LogoPath = logoPng, LogoCorner = LiveCorner.TopRight }, 1280, 720);
        builtW = LiveSceneRenderer.Build(dsc with { Layout = LiveLayout.Waiting, WaitingText = "Buổi học sắp bắt đầu" }, 1280, 720);
    });
    sta.SetApartmentState(ApartmentState.STA);
    sta.Start();
    sta.Join();
    File.Delete(logoPng);
    bool InFrame(LiveOverlayImage o, int W2, int H2) => o.X >= 0 && o.Y >= 0 && o.X + o.W <= W2 && o.Y + o.H <= H2 && o.X % 2 == 0 && o.Y % 2 == 0 && o.W % 2 == 0 && o.H % 2 == 0 && o.Pbgra.Length == o.W * o.H * 4;
    var ovs = built?.Overlays ?? Array.Empty<LiveOverlayImage>();
    Check(built != null && ovs.Count == 2 && ovs.All(o => InFrame(o, 1280, 720)) && built.CamPlaceholder != null && InFrame(built.CamPlaceholder, 1280, 720),
        "vẽ sẵn: logo + dòng chữ + chỗ chờ webcam, khung chẵn trong khung phát");
    if (built != null)
    {
        var logoBox = LiveLayoutMath.LogoBox(built.Settings, 1280, 720);
        var banSlot = LiveLayoutMath.BannerSlot(built.Settings, 1280, 720);
        var logoO = ovs.FirstOrDefault(o => LiveLayoutMath.Overlaps(new LiveRect(o.X, o.Y, o.W, o.H), logoBox));
        Check(logoO != null && logoO.W <= logoBox.W && logoO.H <= logoBox.H && logoO.Pbgra[(logoO.H / 2 * logoO.W + logoO.W / 2) * 4 + 3] > 200, "logo: thu vừa ô góc phải trên, không trong suốt");
        var banO = ovs.FirstOrDefault(o => o != logoO);
        Check(banO != null && banO.X >= banSlot.X && banO.X + banO.W <= banSlot.X + banSlot.W && banO.Y >= banSlot.Y && banO.Pbgra.Where((_, i) => i % 4 == 3).Count(al => al > 200) > banO.W * banO.H / 3,
            "dòng chữ dưới: nền đục, nằm trong ô không đè webcam");
    }
    Check(builtW != null && builtW.Overlays.Any(o => Math.Abs(o.X + o.W / 2 - 640) <= 2 && Math.Abs(o.Y + o.H / 2 - 360) <= 40), "màn hình chờ: chữ ở giữa khung");

    // Bộ đệm micro
    var ring = new PcmRing(18);
    Check(ring.Capacity == 16, "dung lượng làm tròn bội 4 byte (1 mẫu stereo 16 bit)");
    var buf = new byte[32];
    ring.Write(Enumerable.Range(1, 12).Select(i => (byte)i).ToArray(), 12);
    Check(ring.Read(buf, 8) == 8 && Bytes(buf.Take(8).ToArray(), 1, 2, 3, 4, 5, 6, 7, 8), "đọc theo thứ tự ghi");
    ring.Write(Enumerable.Range(13, 12).Select(i => (byte)i).ToArray(), 12);
    Check(ring.Read(buf, 32) == 16 && Bytes(buf.Take(16).ToArray(), Enumerable.Range(9, 16).ToArray()), "vòng qua đầu bộ đệm");
    ring.Write(Enumerable.Range(1, 8).Select(i => (byte)i).ToArray(), 8);
    ring.Write(Enumerable.Range(101, 12).Select(i => (byte)i).ToArray(), 12);
    Check(ring.Read(buf, 32) == 16 && Bytes(buf.Take(16).ToArray(), new[] { 5, 6, 7, 8 }.Concat(Enumerable.Range(101, 12)).ToArray()), "đầy -> bỏ phần cũ nhất (giữ trễ micro thấp)");
    ring.Write(Enumerable.Range(1, 40).Select(i => (byte)i).ToArray(), 40);
    Check(ring.Read(buf, 32) == 16 && buf[0] == 25 && buf[15] == 40, "một lần ghi lớn hơn bộ đệm -> giữ 16 byte mới nhất");

    // Lưu khoá (DPAPI)
    string sp = Path.Combine(Path.GetTempPath(), "mn_live_" + Guid.NewGuid().ToString("N") + ".json");
    try
    {
        Check(LiveStreamSettings.Unprotect(LiveStreamSettings.Protect("FB-Khoá-Bí-Mật")) == "FB-Khoá-Bí-Mật" && LiveStreamSettings.Unprotect("@@@") == null, "DPAPI mã hoá / giải mã khứ hồi; dữ liệu hỏng -> null");
        LiveStreamSettings.Save(sp, new LiveStreamSettings("rtmps://x/app", "FB-SECRET-KEY", true, false, 1));
        var back = LiveStreamSettings.Load(sp);
        Check(!File.ReadAllText(sp).Contains("SECRET") && back == new LiveStreamSettings("rtmps://x/app", "FB-SECRET-KEY", true, false, 1), "lưu: tệp không chứa khoá rõ, đọc lại đúng");
        LiveStreamSettings.Save(sp, new LiveStreamSettings("rtmps://x/app", "FB-SECRET-KEY", false, true, 0));
        Check(LiveStreamSettings.Load(sp).Key == "" && !File.ReadAllText(sp).Contains("SECRET"), "bỏ 'Ghi nhớ' -> không lưu khoá");
        File.WriteAllText(sp, "{ hỏng");
        Check(LiveStreamSettings.Load(sp) == LiveStreamSettings.Default, "tệp cài đặt hỏng -> mặc định Facebook");
    }
    finally { File.Delete(sp); }

    Check(Throws(() => new LiveStreamSession(new LiveStreamOptions("https://x", "k", 1280, 720, 3000, false), _ => { }))
        && Throws(() => new LiveStreamSession(new LiveStreamOptions("rtmps://x/app", " ", 1280, 720, 3000, false), _ => { }))
        && Throws(() => new LiveStreamSession(new LiveStreamOptions("rtmps://x/app", "k", 1281, 720, 3000, false), _ => { })), "phiên phát từ chối URL / khoá / kích thước lẻ");
}
else if (mode == "e2e")
{
    // Phát thật tới ffmpeg -listen: khung 1126x583 (cỡ vùng viết) có thanh xanh chạy ngang, micro tắt (im lặng); 720p hoặc 1080p
    int eh = args.Length > 1 ? int.Parse(args[1]) : 720;
    using var s = new LiveStreamSession(new LiveStreamOptions("rtmp://127.0.0.1:19350/live", "minnote-test", eh * 16 / 9, eh, eh >= 1080 ? 5000 : 3000, false), m => Console.WriteLine("  " + m));
    s.Start();
    const int w = 1126, h = 583;
    var px = new byte[w * h * 4];
    var pin = GCHandle.Alloc(px, GCHandleType.Pinned);
    var clock = Stopwatch.StartNew();
    bool wasLive = false;
    int maxKbps = 0;
    double pushMax = 0; // PushFrame chạy trên luồng chụp của app: không được chờ luồng phát co khung
    long n = 0;         // khung thứ n: thanh xanh dịch đúng 16 điểm ảnh mỗi khung ⇒ bên nhận đo được khung lặp / khung mất (giật)
    try
    {
        while (clock.ElapsedMilliseconds < 7000)
        {
            int bar = (int)(n * 16 % (w - 40));
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    int i = (y * w + x) * 4;
                    bool blue = x >= bar && x < bar + 40;
                    px[i] = 255; px[i + 1] = blue ? (byte)80 : (byte)255; px[i + 2] = blue ? (byte)30 : (byte)255;
                }
            var pt = Stopwatch.StartNew();
            s.PushFrame(pin.AddrOfPinnedObject(), w, h, 0xFFFFFF);
            var snap = s.Snapshot();
            if (snap.State == LiveStreamState.Live) { wasLive = true; if (clock.ElapsedMilliseconds > 2000) pushMax = Math.Max(pushMax, pt.Elapsed.TotalMilliseconds); }
            maxKbps = Math.Max(maxKbps, snap.Kbps);
            if (snap.State == LiveStreamState.Failed) { Console.WriteLine("  lỗi: " + snap.Message); break; }
            // Nhịp 30 hình/giây chính xác như bộ chụp của app (Sleep thô chỉ khi còn xa, sát giờ thì quay vòng)
            n++;
            double due = n * 1000.0 / 30;
            while (clock.Elapsed.TotalMilliseconds < due) { if (due - clock.Elapsed.TotalMilliseconds > 20) Thread.Sleep(1); else Thread.SpinWait(64); }
        }
        s.Stop();
        var end = Stopwatch.StartNew();
        while (s.Snapshot().State is not (LiveStreamState.Stopped or LiveStreamState.Failed) && end.ElapsedMilliseconds < 10000) Thread.Sleep(50);
        Check(wasLive, "e2e: lên sóng tới máy chủ RTMP cục bộ");
        Check(s.Snapshot().State == LiveStreamState.Stopped, "e2e: dừng sạch (" + s.Snapshot().Message + ")");
        Check(maxKbps > 300 && maxKbps < 6000, $"e2e: tốc độ gửi hợp lý ({maxKbps} kbps)");
        Check(pushMax < 5, $"e2e {eh}p: nhận khung không phải chờ luồng phát (chậm nhất {pushMax:F1} ms < 5 ms)");
    }
    finally { pin.Free(); }
}
else if (mode == "ui")
{
    // Như người dùng: Phát lên Facebook / YouTube → nhập máy chủ + khoá → Bắt đầu phát → Dừng phát → đóng
    string cfg = LiveStreamSettings.DefaultPath;
    byte[]? backup = File.Exists(cfg) ? File.ReadAllBytes(cfg) : null;
    LiveStreamSettings.Save(cfg, new LiveStreamSettings("rtmp://127.0.0.1:19350/live", "minnote-test", true, false, 0));
    string sceneCfg = LiveSceneSettings.DefaultPath; // cảnh của người dùng: cất đi, test chạy với cảnh mặc định (Chỉ bảng, không webcam)
    byte[]? sceneBackup = File.Exists(sceneCfg) ? File.ReadAllBytes(sceneCfg) : null;
    LiveSceneSettings.Save(sceneCfg, LiveSceneSettings.Default);
    System.Windows.Application? app = null;
    LiveStageController? live = null;
    var ready = new ManualResetEventSlim();
    var ui = new Thread(() =>
    {
        app = new System.Windows.Application { ShutdownMode = System.Windows.ShutdownMode.OnExplicitShutdown };
        var grid = new System.Windows.Controls.Grid();
        grid.ColumnDefinitions.Add(new System.Windows.Controls.ColumnDefinition());
        grid.ColumnDefinitions.Add(new System.Windows.Controls.ColumnDefinition());
        var red = new System.Windows.Controls.Border { Background = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(0xE0, 0, 0)) };
        var blue = new System.Windows.Controls.Border { Background = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(0, 0, 0xE0)) };
        System.Windows.Controls.Grid.SetColumn(blue, 1);
        grid.Children.Add(red);
        grid.Children.Add(blue);
        var owner = new System.Windows.Window { Title = "MinNote test owner", Left = 40, Top = 40, Width = 960, Height = 580, WindowStartupLocation = System.Windows.WindowStartupLocation.Manual, Content = grid };
        owner.Show();
        live = new LiveStageController(owner, () => grid, m => Console.WriteLine("  " + m));
        LiveStreamDialog.ShowOrActivate(owner, live, m => Console.WriteLine("  " + m));
        ready.Set();
        app.Run();
    });
    ui.SetApartmentState(ApartmentState.STA);
    ui.Start();
    ready.Wait(15000);
    T OnUi<T>(Func<T> f) => app!.Dispatcher.Invoke(f);
    T? WaitFor<T>(Func<T?> f, int ms) where T : class
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < ms) { var r = f(); if (r != null) return r; Thread.Sleep(200); }
        return null;
    }
    AutomationElement? Button(AutomationElement root, string name) => root.FindFirst(TreeScope.Descendants, new AndCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button), new PropertyCondition(AutomationElement.NameProperty, name)));
    bool Press(AutomationElement root, string name)
    {
        var b = Button(root, name);
        if (b == null) return false;
        ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
        return true;
    }
    AutomationElement? FindWindow(string name) => WaitFor(() => AutomationElement.RootElement
        .FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ProcessIdProperty, Environment.ProcessId))
        .Cast<AutomationElement>()
        .Select(w => w.Current.Name == name ? w : w.FindFirst(TreeScope.Children, new PropertyCondition(AutomationElement.NameProperty, name)))
        .FirstOrDefault(w => w != null), 10000);
    System.Windows.Window? AppWindow(string title) => app!.Windows.Cast<System.Windows.Window>().FirstOrDefault(w => w.Title == title);
    bool Excluded(string title) => OnUi(() => AppWindow(title) is System.Windows.Window w && GetWindowDisplayAffinity(new System.Windows.Interop.WindowInteropHelper(w).Handle, out uint a) && a == 0x11);
    System.Windows.Controls.MenuItem[] LiveMenu() => OnUi(() => AppWindow("MinNote — Live")?.ContextMenu?.Items.OfType<System.Windows.Controls.MenuItem>().ToArray() ?? Array.Empty<System.Windows.Controls.MenuItem>());
    bool ClickMenu(string name) => OnUi(() =>
    {
        var mi = AppWindow("MinNote — Live")?.ContextMenu?.Items.OfType<System.Windows.Controls.MenuItem>().FirstOrDefault(m => m.Header?.ToString() == name);
        mi?.RaiseEvent(new System.Windows.RoutedEventArgs(System.Windows.Controls.MenuItem.ClickEvent));
        return mi != null;
    });
    string? FindText(AutomationElement root, Func<string, bool> ok) => root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text))
        .Cast<AutomationElement>().Select(e => e.Current.Name).FirstOrDefault(ok);
    try
    {
        // Cửa sổ có Owner nằm dưới cửa sổ chủ trong cây UI Automation, không ở gốc desktop
        var title = new PropertyCondition(AutomationElement.NameProperty, "MinNote — Phát trực tiếp");
        var dlg = WaitFor(() => AutomationElement.RootElement
            .FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ProcessIdProperty, Environment.ProcessId))
            .Cast<AutomationElement>()
            .Select(w => w.Current.Name == "MinNote — Phát trực tiếp" ? w : w.FindFirst(TreeScope.Children, title))
            .FirstOrDefault(w => w != null), 10000);
        Check(dlg != null, "ui: mở hộp thoại Phát trực tiếp");
        if (dlg != null)
        {
            Check(FindText(dlg, t => t == "Chưa phát.") != null && Button(dlg, "Mở Facebook Live Producer") != null, "ui: trạng thái ban đầu + nút Live Producer");
            Check(Press(dlg, "Bắt đầu phát"), "ui: bấm Bắt đầu phát");
            string? onAir = WaitFor(() => FindText(dlg, t => t.StartsWith("● ĐANG PHÁT")), 15000);
            Check(onAir != null, "ui: hiện " + (onAir ?? "(không lên sóng)"));
            Check(OnUi(() => live!.IsOpen && live.Streamer != null), "ui: tự mở cửa sổ Live và gắn luồng phát");
            Thread.Sleep(2500);
            var (cpath, cfps) = OnUi(() => (live!.CapturePath, live.CaptureFps));
            Check(cpath == "dda" && cfps >= 28 && cfps <= 32, $"ui: Live chụp bằng Desktop Duplication trên luồng nền ({cpath}), {cfps:F1} hình/giây (đồng hồ cũ ~21)");
            // Đo khi Live chụp bằng Desktop Duplication suốt lượt đo. Cửa sổ ngoài (của người dùng) đè vùng viết ⇒ Live chuyển sang
            // PrintWindow (đường cũ, có chạm luồng giao diện) ⇒ lượt đó không đại diện, đo lại (tối đa 3 lượt)
            var lat = new List<double>();
            bool cleanRound = false;
            for (int round = 0; round < 3 && !cleanRound; round++)
            {
                lat.Clear();
                cleanRound = true;
                for (int i = 0; i < 150; i++)
                {
                    var t0 = Stopwatch.StartNew();
                    app!.Dispatcher.Invoke(() => { }, System.Windows.Threading.DispatcherPriority.Input);
                    lat.Add(t0.Elapsed.TotalMilliseconds);
                    cleanRound &= live!.CapturePath == "dda";
                    Thread.Sleep(7);
                }
                if (!cleanRound) Console.WriteLine($"  (lượt đo {round + 1}: vùng viết bị cửa sổ khác đè, Live chụp bằng {live!.CapturePath} ⇒ đo lại)");
            }
            lat.Sort();
            Check(cleanRound && lat[lat.Count * 95 / 100] < 12, $"ui: luồng giao diện không bị việc chụp chặn (p95 {lat[lat.Count * 95 / 100]:F1} ms, chậm nhất {lat[^1]:F1} ms; BitBlt cũ 22–42 ms mỗi khung){(cleanRound ? "" : " — vùng viết bị đè suốt 3 lượt")}");
            Check(OnUi(() => app!.Windows.Cast<System.Windows.Window>().Where(w => w.Title == "MinNote — Phát trực tiếp")
                    .Any(w => GetWindowDisplayAffinity(new System.Windows.Interop.WindowInteropHelper(w).Handle, out uint a) && a == 0x11)),
                "ui: hộp thoại phát loại khỏi ảnh chụp (không lọt lên sóng, không bắt Live chụp chậm bằng PrintWindow)");
            Thread.Sleep(6000);
            Check(WaitFor(() => FindText(dlg, t => t.StartsWith("Tốc độ gửi")), 3000) != null, "ui: hiện tốc độ gửi");
            // Đổi cảnh ngay khi đang phát: bấm ô bố cục như người dùng; bên nhận kiểm khung hình tại mốc in ra
            Check(Press(dlg, "Màn hình chờ"), "ui: bấm bố cục Màn hình chờ khi đang phát");
            // InvokePattern của WPF chỉ xếp lượt bấm vào hàng đợi giao diện ⇒ chờ tối đa 2 giây cho tới khi luồng phát nhận cảnh, rồi mới đánh mốc
            bool waitingOn = SpinWait.SpinUntil(() => OnUi(() => live!.Streamer?.Scene.Settings.Layout) == LiveLayout.Waiting, 2000);
            Console.WriteLine($"MARK waiting {OnUi(() => live!.Streamer?.Snapshot().LiveFor.TotalSeconds ?? -1).ToString("F2", System.Globalization.CultureInfo.InvariantCulture)}");
            Check(waitingOn, "ui: luồng phát nhận cảnh Màn hình chờ");
            // Cửa sổ Live (Meet / Zoom / OBS chia sẻ cửa sổ này) cũng hiện đúng cảnh: khung ghép 1280x720 màu nền cảnh
            bool liveScene = SpinWait.SpinUntil(() => OnUi(() => live!.WindowShowsScene && live.PreviewImage is System.Windows.Media.Imaging.BitmapSource b && b.PixelWidth == 1280 && b.PixelHeight == 720), 3000);
            var lpx = new byte[4];
            if (liveScene) Thread.Sleep(LiveCompositor.FadeMs + 250); // khung đầu = hình bảng đang hiện, mờ dần xong mới là nền cảnh
            if (liveScene) OnUi(() => { ((System.Windows.Media.Imaging.BitmapSource)live!.PreviewImage!).CopyPixels(new System.Windows.Int32Rect(40, 40, 1, 1), lpx, 4, 0); return 0; });
            Check(liveScene && Math.Abs(lpx[2] - 15) <= 6 && Math.Abs(lpx[1] - 23) <= 6 && Math.Abs(lpx[0] - 42) <= 6, $"ui: cửa sổ Live cũng hiện Màn hình chờ (khung ghép 1280x720, RGB {lpx[2]},{lpx[1]},{lpx[0]})");
            Thread.Sleep(2500);
            // Chuột phải cửa sổ Live: đổi bố cục nhanh + mở bảng Cảnh Live (menu là cửa sổ riêng, không lọt vào khung chia sẻ)
            var menuNames = LiveMenu().Select(m => OnUi(() => m.Header?.ToString() ?? "")).ToArray();
            Check(new[] { "Chỉ bảng", "Bảng + webcam", "Webcam lớn", "Cạnh nhau", "Màn hình chờ", "Webcam, logo, chữ trên sóng…" }.All(menuNames.Contains),
                "ui: chuột phải cửa sổ Live có 5 bố cục + Webcam, logo, chữ trên sóng…");
            Check(ClickMenu("Chỉ bảng"), "ui: chuột phải cửa sổ Live → Chỉ bảng");
            bool boardBack = SpinWait.SpinUntil(() => OnUi(() => live!.Streamer?.Scene.Settings.Layout == LiveLayout.Board && !live.WindowShowsScene), 3000);
            Check(boardBack, "ui: luồng phát + cửa sổ Live về Chỉ bảng (mờ dần xong, cửa sổ hiện thẳng bảng)");
            Check(ClickMenu("Webcam, logo, chữ trên sóng…"), "ui: mở bảng Cảnh Live từ cửa sổ Live");
            var sceneWin = FindWindow("MinNote — Cảnh Live");
            Check(sceneWin != null && Button(sceneWin, "Bảng + webcam") != null && Button(sceneWin, "Chọn logo…") != null && Excluded("MinNote — Cảnh Live"),
                "ui: bảng Cảnh Live có bố cục + webcam + logo, loại khỏi ảnh chụp");
            string? scenePng = Environment.GetEnvironmentVariable("MINNOTE_LIVE_SCENE_WINDOW");
            if (!string.IsNullOrEmpty(scenePng)) OnUi(() =>
            {
                if (AppWindow("MinNote — Cảnh Live") is not System.Windows.Window w) return 0;
                var root = (System.Windows.FrameworkElement)System.Windows.Media.VisualTreeHelper.GetChild(w, 0);
                var bmp = new System.Windows.Media.Imaging.RenderTargetBitmap((int)root.ActualWidth, (int)root.ActualHeight, 96, 96, System.Windows.Media.PixelFormats.Pbgra32);
                bmp.Render(root);
                var enc = new System.Windows.Media.Imaging.PngBitmapEncoder();
                enc.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bmp));
                using var fs = File.Create(scenePng);
                enc.Save(fs);
                return 0;
            });
            if (sceneWin != null) ((WindowPattern)sceneWin.GetCurrentPattern(WindowPattern.Pattern)).Close();
            Thread.Sleep(800);
            Check(OnUi(() => AppWindow("MinNote — Cảnh Live") == null), "ui: đóng bảng Cảnh Live");
            string? png = Environment.GetEnvironmentVariable("MINNOTE_LIVE_DIALOG");
            if (!string.IsNullOrEmpty(png)) OnUi(() =>
            {
                foreach (System.Windows.Window w in app!.Windows)
                {
                    if (w.Title != "MinNote — Phát trực tiếp") continue;
                    var root = (System.Windows.FrameworkElement)System.Windows.Media.VisualTreeHelper.GetChild(w, 0);
                    var bmp = new System.Windows.Media.Imaging.RenderTargetBitmap((int)root.ActualWidth, (int)root.ActualHeight, 96, 96, System.Windows.Media.PixelFormats.Pbgra32);
                    bmp.Render(root);
                    var enc = new System.Windows.Media.Imaging.PngBitmapEncoder();
                    enc.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bmp));
                    using var fs = File.Create(png);
                    enc.Save(fs);
                }
                return 0;
            });
            Check(Press(dlg, "Dừng phát"), "ui: bấm Dừng phát");
            string? stopped = WaitFor(() => FindText(dlg, t => t.StartsWith("Đã dừng")), 15000);
            Check(stopped != null && WaitFor(() => Button(dlg, "Bắt đầu phát"), 3000) != null, "ui: dừng xong (" + stopped + "), nút trở lại Bắt đầu phát");
            Check(OnUi(() => live!.Streamer == null && live.IsOpen), "ui: gỡ luồng khỏi cửa sổ Live, Live vẫn mở");
            ((WindowPattern)dlg.GetCurrentPattern(WindowPattern.Pattern)).Close();
            Thread.Sleep(800);
            Check(File.Exists(cfg) && !File.ReadAllText(cfg).Contains("minnote-test") && LiveStreamSettings.Load(cfg).Key == "minnote-test", "ui: đóng hộp thoại lưu cài đặt, khoá chỉ ở dạng mã hoá");
        }
    }
    finally
    {
        OnUi(() => { live?.SetOpen(false); app!.Shutdown(); return 0; });
        ui.Join(5000);
        if (backup != null) File.WriteAllBytes(cfg, backup); else File.Delete(cfg);
        if (sceneBackup != null) File.WriteAllBytes(sceneCfg, sceneBackup); else File.Delete(sceneCfg);
    }
}
else if (mode == "cam")
{
    // Chỉ chạy khi gọi -Camera: bật webcam thật ~3 giây, đếm khung trong bộ nhớ (không lưu ảnh nào)
    var devs = LiveWebcam.ListDevices();
    Console.WriteLine("  webcam: " + (devs.Count == 0 ? "(không có)" : string.Join(" | ", devs)));
    if (devs.Count == 0) Console.WriteLine("SKIP không có webcam");
    else
    {
        using var cam = LiveWebcam.Start(devs[0], m => Console.WriteLine("  " + m));
        Check(cam != null, "webcam: mở được thiết bị đầu tiên");
        if (cam != null)
        {
            byte[] buf = Array.Empty<byte>();
            long seq = 0;
            int cw = 0, ch = 0, got = 0;
            var t = Stopwatch.StartNew();
            while (t.ElapsedMilliseconds < 1000) { cam.TryCopyLatest(ref buf, out cw, out ch, ref seq); Thread.Sleep(10); } // khởi động / tự cân sáng
            long seq0 = seq;
            t.Restart();
            while (t.ElapsedMilliseconds < 2000) { if (cam.TryCopyLatest(ref buf, out cw, out ch, ref seq)) got++; Thread.Sleep(5); }
            bool varied = cw > 0 && buf.Take(cw * ch * 4).Where((_, i) => i % 4 != 3).Distinct().Count() > 8;
            Check(cw >= 320 && ch >= 240 && got >= 20 && varied, $"webcam: nhận hình {cw}x{ch}, {got / 2.0:F0} hình/giây, có nội dung");
        }
    }
}
else if (mode == "probe-fb")
{
    var ep = RtmpWire.ParseServerUrl(LiveStreamSettings.FacebookServer)!;
    string code;
    try { code = RtmpPublisher.Probe(ep, CancellationToken.None); } catch (Exception ex) { code = "lỗi: " + ex.Message; }
    Console.WriteLine("  Facebook trả lời: " + code);
    Check(code == "NetConnection.Connect.Success", "Facebook: bắt tay TLS + RTMP + connect thành công (không publish)");
}

Console.WriteLine(fails == 0 ? "ALL PASSED" : $"{fails} FAILED");
return fails == 0 ? 0 : 1;
'@
Set-Content -Path (Join-Path $dir 'Program.cs') -Value $program -Encoding utf8

$code = 0
$ff = $null
try {
    dotnet build (Join-Path $dir 'T.csproj') -v quiet -nologo | Out-Null
    if ($LASTEXITCODE -ne 0) { dotnet build (Join-Path $dir 'T.csproj') -v minimal -nologo; exit 1 }
    $exe = Join-Path $dir 'bin\Debug\net10.0-windows\T.exe'

    & $exe unit
    if ($LASTEXITCODE -ne 0) { $code = 1 }

    $ffmpeg = (Get-Command ffmpeg -ErrorAction Ignore).Source
    if (-not $ffmpeg) { $ffmpeg = Get-ChildItem 'C:\Program Files\ffmpeg-*\bin\ffmpeg.exe' -ErrorAction Ignore | Select-Object -First 1 -ExpandProperty FullName }
    if ($SkipE2E -or -not $ffmpeg) {
        Write-Output 'SKIP e2e (không có ffmpeg hoặc -SkipE2E)'
    } else {
        $ffprobe = Join-Path (Split-Path $ffmpeg) 'ffprobe.exe'
        foreach ($eh in @(1080, 720)) {
        $ew = $eh * 16 / 9
        $flv = Join-Path $dir "nhan$eh.flv"
        $ff = Start-Process -FilePath $ffmpeg -PassThru -NoNewWindow -RedirectStandardError (Join-Path $dir "ffmpeg$eh.log") -ArgumentList @(
            '-hide_banner', '-loglevel', 'error', '-listen', '1', '-timeout', '30',
            '-i', 'rtmp://127.0.0.1:19350/live/minnote-test', '-c', 'copy', '-y', $flv)
        Start-Sleep -Milliseconds 1500
        & $exe e2e $eh
        if ($LASTEXITCODE -ne 0) { $code = 1 }
        if (-not $ff.WaitForExit(15000)) { Stop-Process -Id $ff.Id -Force; Write-Output 'FAIL ffmpeg không tự kết thúc khi bên phát ngắt'; $code = 1 }
        $info = & $ffprobe -v error -count_frames -show_entries 'stream=codec_type,codec_name,profile,has_b_frames,width,height,sample_rate,channels,nb_read_frames:format=duration' -of json $flv | ConvertFrom-Json
        $v = $info.streams | Where-Object codec_type -eq 'video'
        $a = $info.streams | Where-Object codec_type -eq 'audio'
        $dur = [double]::Parse($info.format.duration, [Globalization.CultureInfo]::InvariantCulture)
        $ok = $v.codec_name -eq 'h264' -and $v.profile -eq 'Main' -and $v.has_b_frames -eq 0 -and $a.profile -eq 'LC' -and $v.width -eq $ew -and $v.height -eq $eh -and $a.codec_name -eq 'aac' -and $a.sample_rate -eq '48000' -and $a.channels -eq 2 -and $dur -gt 4 -and $dur -lt 9
        Write-Output ("{0} ffprobe: video {1} {8} (B-frame {9}) {2}x{3}, audio {4}-{10} {5} Hz {6} kênh, dài {7:0.0} s" -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $v.codec_name, $v.width, $v.height, $a.codec_name, $a.sample_rate, $a.channels, $dur, $v.profile, $v.has_b_frames, $a.profile)
        if (-not $ok) { $code = 1 }
        $fps = [int]$v.nb_read_frames / [Math]::Max(0.1, $dur)
        $fok = $fps -ge 28
        Write-Output ("{0} {1}p: nhận được {2:0.0} hình/giây (≥ 28; bỏ khung khi co / mã hoá không kịp)" -f ($(if ($fok) { 'PASS' } else { 'FAIL' })), $eh, $fps)
        if (-not $fok) { $code = 1 }
        $keys = @(& $ffprobe -v error -select_streams v:0 -skip_frame nokey -show_entries frame=pts_time -of csv=p=0 $flv | ForEach-Object { $t = ($_ -split ',')[0].Trim(); if ($t) { [double]::Parse($t, [Globalization.CultureInfo]::InvariantCulture) } })
        $gaps = @(); for ($i = 1; $i -lt $keys.Count; $i++) { $gaps += $keys[$i] - $keys[$i - 1] }
        $maxGap = if ($gaps.Count) { ($gaps | Measure-Object -Maximum).Maximum } else { 99 }
        $kok = $keys.Count -ge 2 -and $maxGap -le 2.5
        Write-Output ("{0} khung khoá: {1} cái, cách nhau tối đa {2:0.00} s (Facebook: ≤ 4 s)" -f ($(if ($kok) { 'PASS' } else { 'FAIL' })), $keys.Count, $maxGap)
        if (-not $kok) { $code = 1 }
        $ErrorActionPreference = 'Continue' # PS 5.1: stderr của lệnh ngoài qua 2>&1 thành lỗi dừng script
        $decodeErr = & $ffmpeg -v error -i $flv -f null - 2>&1 | Out-String
        $ErrorActionPreference = 'Stop'
        $dok = [string]::IsNullOrWhiteSpace($decodeErr)
        Write-Output ("{0} giải mã toàn bộ tệp nhận được không lỗi" -f ($(if ($dok) { 'PASS' } else { "FAIL ($($decodeErr.Trim()))" })))
        if (-not $dok) { $code = 1 }
        # Độ mượt: thanh xanh dịch đúng 1 bước mỗi khung gửi ⇒ khung nhận được phải dịch đều (khung lặp = giật, khung mất = nhảy cóc)
        $gray = Join-Path $dir "bar$eh.gray"
        & $ffmpeg -v error -i $flv -vf 'crop=iw:4:0:ih/2,scale=320:1:flags=area' -f rawvideo -pix_fmt gray -y $gray
        $g = [IO.File]::ReadAllBytes($gray)
        $pos = @(for ($f = 0; $f -lt [int]($g.Length / 320); $f++) {
            $sw = 0.0; $sx = 0.0
            for ($x = 0; $x -lt 320; $x++) { $d = 255 - $g[$f * 320 + $x]; if ($d -gt 60) { $sw += $d; $sx += $d * $x } }
            if ($sw -gt 0) { $sx / $sw } else { -1 }
        })
        $steps = @(for ($i = 1; $i -lt $pos.Count; $i++) { if ($pos[$i] -ge 0 -and $pos[$i - 1] -ge 0) { $d = $pos[$i] - $pos[$i - 1]; if ($d -gt -50) { $d } } })
        $good = @($steps | Where-Object { [Math]::Abs($_ - 4.55) -lt 1.6 }).Count
        $rep = @($steps | Where-Object { [Math]::Abs($_) -lt 1 }).Count
        $ratio = if ($steps.Count) { $good / $steps.Count } else { 0 }
        $sok = $steps.Count -ge 120 -and $ratio -ge 0.95
        Write-Output ("{0} {1}p mượt: {2}/{3} khung dịch đều ({4:P0}), {5} khung lặp (≥ 95%)" -f ($(if ($sok) { 'PASS' } else { 'FAIL' })), $eh, $good, $steps.Count, $ratio, $rep)
        if (-not $sok) { $code = 1 }
        if ($env:MINNOTE_LIVE_FRAME -and $eh -eq 720) { & $ffmpeg -v error -ss 3 -i $flv -frames:v 1 -y $env:MINNOTE_LIVE_FRAME }
        }
    }

    if ($Ui -and $ffmpeg) {
        $ffprobe = Join-Path (Split-Path $ffmpeg) 'ffprobe.exe'
        $uiFlv = Join-Path $dir 'ui.flv'
        $ff = Start-Process -FilePath $ffmpeg -PassThru -NoNewWindow -RedirectStandardError (Join-Path $dir 'ffmpeg-ui.log') -ArgumentList @(
            '-hide_banner', '-loglevel', 'error', '-listen', '1', '-timeout', '60',
            '-i', 'rtmp://127.0.0.1:19350/live/minnote-test', '-c', 'copy', '-y', $uiFlv)
        Start-Sleep -Milliseconds 1500
        $uiOut = @(& $exe ui)
        if ($LASTEXITCODE -ne 0) { $code = 1 }
        $uiOut | Write-Output
        $markLine = $uiOut | Where-Object { $_ -like 'MARK waiting *' } | Select-Object -First 1
        $markAt = if ($markLine) { [double]::Parse(($markLine -split ' ')[2], [Globalization.CultureInfo]::InvariantCulture) } else { -1 }
        if (-not $ff.WaitForExit(15000)) { Stop-Process -Id $ff.Id -Force; Write-Output 'FAIL ffmpeg không tự kết thúc khi bên phát ngắt'; $code = 1 }
        $raw = Join-Path $dir 'ui.rgb'
        & $ffmpeg -v error -ss 3 -i $uiFlv -frames:v 1 -vf scale=16:9 -f rawvideo -pix_fmt rgb24 -y $raw
        $px = if (Test-Path $raw) { [IO.File]::ReadAllBytes($raw) } else { @() }
        $l = if ($px.Length -eq 432) { $px[((4 * 16 + 4) * 3)..((4 * 16 + 4) * 3 + 2)] } else { @(0, 0, 0) }
        $r = if ($px.Length -eq 432) { $px[((4 * 16 + 11) * 3)..((4 * 16 + 11) * 3 + 2)] } else { @(0, 0, 0) }
        $cok = $l[0] -gt 150 -and $l[2] -lt 90 -and $r[2] -gt 150 -and $r[0] -lt 90
        Write-Output ("{0} ui: khung nhận được đúng nội dung cửa sổ (trái RGB {1}, phải RGB {2})" -f ($(if ($cok) { 'PASS' } else { 'FAIL' })), ($l -join ','), ($r -join ','))
        if (-not $cok) { $code = 1 }
        $wraw = Join-Path $dir 'ui-wait.rgb'
        if ($markAt -ge 0) { & $ffmpeg -v error -ss ($markAt + 1.2).ToString([Globalization.CultureInfo]::InvariantCulture) -i $uiFlv -frames:v 1 -vf scale=16:9 -f rawvideo -pix_fmt rgb24 -y $wraw }
        $wp = if (Test-Path $wraw) { [IO.File]::ReadAllBytes($wraw) } else { @() }
        $wc = if ($wp.Length -eq 432) { $wp[((1 * 16 + 1) * 3)..((1 * 16 + 1) * 3 + 2)] } else { @(255, 255, 255) }
        $wok = $wc[0] -lt 60 -and $wc[1] -lt 60 -and $wc[2] -lt 80 -and $wc[2] -ge $wc[0]
        Write-Output ("{0} ui: sau khi bấm Màn hình chờ ({1:0.0} s) khung phát đổi sang nền cảnh (RGB {2})" -f ($(if ($wok) { 'PASS' } else { 'FAIL' })), $markAt, ($wc -join ','))
        if (-not $wok) { $code = 1 }
        if ($env:MINNOTE_LIVE_UI_WAIT_FRAME -and $markAt -ge 0) { & $ffmpeg -v error -ss ($markAt + 1.2).ToString([Globalization.CultureInfo]::InvariantCulture) -i $uiFlv -frames:v 1 -y $env:MINNOTE_LIVE_UI_WAIT_FRAME }
        if ($env:MINNOTE_LIVE_UI_FRAME) { & $ffmpeg -v error -ss 3 -i $uiFlv -frames:v 1 -y $env:MINNOTE_LIVE_UI_FRAME }
    }

    if ($Camera) {
        & $exe cam
        if ($LASTEXITCODE -ne 0) { $code = 1 }
    }

    if ($ProbeFacebook) {
        & $exe probe-fb
        if ($LASTEXITCODE -ne 0) { $code = 1 }
    }
} finally {
    if ($ff -and -not $ff.HasExited) { Stop-Process -Id $ff.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
}
Write-Output ($(if ($code -eq 0) { 'LIVE STREAM: ALL PASSED' } else { 'LIVE STREAM: FAILED' }))
exit $code
# DM-COPYRIGHT-CORE: DoMiinhMath
