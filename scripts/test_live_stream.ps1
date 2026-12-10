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
# Chạy: powershell -File scripts/test_live_stream.ps1 [-ProbeFacebook] [-SkipE2E] [-Ui]   (cần build Release trước)
param([switch]$ProbeFacebook, [switch]$SkipE2E, [switch]$Ui)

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
    Check(LiveStreamSession.ColorRef(0x112233) == 0x332211, "màu nền 0xRRGGBB -> COLORREF");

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
    // Phát thật tới ffmpeg -listen: khung 1126x583 (cỡ vùng viết) có thanh xanh chạy ngang, micro tắt (im lặng)
    using var s = new LiveStreamSession(new LiveStreamOptions("rtmp://127.0.0.1:19350/live", "minnote-test", 1280, 720, 3000, false), m => Console.WriteLine("  " + m));
    s.Start();
    const int w = 1126, h = 583;
    var px = new byte[w * h * 4];
    var pin = GCHandle.Alloc(px, GCHandleType.Pinned);
    var clock = Stopwatch.StartNew();
    bool wasLive = false;
    int maxKbps = 0;
    try
    {
        while (clock.ElapsedMilliseconds < 7000)
        {
            int bar = (int)(clock.ElapsedMilliseconds / 8 % (w - 40));
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    int i = (y * w + x) * 4;
                    bool blue = x >= bar && x < bar + 40;
                    px[i] = 255; px[i + 1] = blue ? (byte)80 : (byte)255; px[i + 2] = blue ? (byte)30 : (byte)255;
                }
            s.PushFrame(pin.AddrOfPinnedObject(), w, h, 0xFFFFFF);
            var snap = s.Snapshot();
            if (snap.State == LiveStreamState.Live) wasLive = true;
            maxKbps = Math.Max(maxKbps, snap.Kbps);
            if (snap.State == LiveStreamState.Failed) { Console.WriteLine("  lỗi: " + snap.Message); break; }
            Thread.Sleep(33);
        }
        s.Stop();
        var end = Stopwatch.StartNew();
        while (s.Snapshot().State is not (LiveStreamState.Stopped or LiveStreamState.Failed) && end.ElapsedMilliseconds < 10000) Thread.Sleep(50);
        Check(wasLive, "e2e: lên sóng tới máy chủ RTMP cục bộ");
        Check(s.Snapshot().State == LiveStreamState.Stopped, "e2e: dừng sạch (" + s.Snapshot().Message + ")");
        Check(maxKbps > 300 && maxKbps < 6000, $"e2e: tốc độ gửi hợp lý ({maxKbps} kbps)");
    }
    finally { pin.Free(); }
}
else if (mode == "ui")
{
    // Như người dùng: Phát lên Facebook / YouTube → nhập máy chủ + khoá → Bắt đầu phát → Dừng phát → đóng
    string cfg = LiveStreamSettings.DefaultPath;
    byte[]? backup = File.Exists(cfg) ? File.ReadAllBytes(cfg) : null;
    LiveStreamSettings.Save(cfg, new LiveStreamSettings("rtmp://127.0.0.1:19350/live", "minnote-test", true, false, 0));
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
            Thread.Sleep(6000);
            Check(WaitFor(() => FindText(dlg, t => t.StartsWith("Tốc độ gửi")), 3000) != null, "ui: hiện tốc độ gửi");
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
        $flv = Join-Path $dir 'nhan.flv'
        $ff = Start-Process -FilePath $ffmpeg -PassThru -NoNewWindow -RedirectStandardError (Join-Path $dir 'ffmpeg.log') -ArgumentList @(
            '-hide_banner', '-loglevel', 'error', '-listen', '1', '-timeout', '30',
            '-i', 'rtmp://127.0.0.1:19350/live/minnote-test', '-c', 'copy', '-y', $flv)
        Start-Sleep -Milliseconds 1500
        & $exe e2e
        if ($LASTEXITCODE -ne 0) { $code = 1 }
        if (-not $ff.WaitForExit(15000)) { Stop-Process -Id $ff.Id -Force; Write-Output 'FAIL ffmpeg không tự kết thúc khi bên phát ngắt'; $code = 1 }
        $info = & $ffprobe -v error -show_entries 'stream=codec_type,codec_name,profile,has_b_frames,width,height,sample_rate,channels:format=duration' -of json $flv | ConvertFrom-Json
        $v = $info.streams | Where-Object codec_type -eq 'video'
        $a = $info.streams | Where-Object codec_type -eq 'audio'
        $dur = [double]$info.format.duration
        $ok = $v.codec_name -eq 'h264' -and $v.profile -eq 'Main' -and $v.has_b_frames -eq 0 -and $a.profile -eq 'LC' -and $v.width -eq 1280 -and $v.height -eq 720 -and $a.codec_name -eq 'aac' -and $a.sample_rate -eq '48000' -and $a.channels -eq 2 -and $dur -gt 4 -and $dur -lt 9
        Write-Output ("{0} ffprobe: video {1} {8} (B-frame {9}) {2}x{3}, audio {4}-{10} {5} Hz {6} kênh, dài {7:0.0} s" -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $v.codec_name, $v.width, $v.height, $a.codec_name, $a.sample_rate, $a.channels, $dur, $v.profile, $v.has_b_frames, $a.profile)
        if (-not $ok) { $code = 1 }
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
        if ($env:MINNOTE_LIVE_FRAME) { & $ffmpeg -v error -ss 3 -i $flv -frames:v 1 -y $env:MINNOTE_LIVE_FRAME }
    }

    if ($Ui -and $ffmpeg) {
        $ffprobe = Join-Path (Split-Path $ffmpeg) 'ffprobe.exe'
        $uiFlv = Join-Path $dir 'ui.flv'
        $ff = Start-Process -FilePath $ffmpeg -PassThru -NoNewWindow -RedirectStandardError (Join-Path $dir 'ffmpeg-ui.log') -ArgumentList @(
            '-hide_banner', '-loglevel', 'error', '-listen', '1', '-timeout', '60',
            '-i', 'rtmp://127.0.0.1:19350/live/minnote-test', '-c', 'copy', '-y', $uiFlv)
        Start-Sleep -Milliseconds 1500
        & $exe ui
        if ($LASTEXITCODE -ne 0) { $code = 1 }
        if (-not $ff.WaitForExit(15000)) { Stop-Process -Id $ff.Id -Force; Write-Output 'FAIL ffmpeg không tự kết thúc khi bên phát ngắt'; $code = 1 }
        $raw = Join-Path $dir 'ui.rgb'
        & $ffmpeg -v error -ss 3 -i $uiFlv -frames:v 1 -vf scale=16:9 -f rawvideo -pix_fmt rgb24 -y $raw
        $px = if (Test-Path $raw) { [IO.File]::ReadAllBytes($raw) } else { @() }
        $l = if ($px.Length -eq 432) { $px[((4 * 16 + 4) * 3)..((4 * 16 + 4) * 3 + 2)] } else { @(0, 0, 0) }
        $r = if ($px.Length -eq 432) { $px[((4 * 16 + 11) * 3)..((4 * 16 + 11) * 3 + 2)] } else { @(0, 0, 0) }
        $cok = $l[0] -gt 150 -and $l[2] -lt 90 -and $r[2] -gt 150 -and $r[0] -lt 90
        Write-Output ("{0} ui: khung nhận được đúng nội dung cửa sổ (trái RGB {1}, phải RGB {2})" -f ($(if ($cok) { 'PASS' } else { 'FAIL' })), ($l -join ','), ($r -join ','))
        if (-not $cok) { $code = 1 }
        if ($env:MINNOTE_LIVE_UI_FRAME) { & $ffmpeg -v error -ss 3 -i $uiFlv -frames:v 1 -y $env:MINNOTE_LIVE_UI_FRAME }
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
