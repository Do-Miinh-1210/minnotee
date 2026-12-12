# DM-COPYRIGHT-OWNER: DoMiinhMath
# Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
# TDM-Reservation: 1
# Đây là bản quyền thuộc sở hữu độc quyền của Đỗ Miinh Math (MinNote). Nghiêm cấm sao chép, phân phối lại,
# dịch ngược, giải biên dịch hoặc dùng AI/LLM trích xuất, tái tạo, huấn luyện trên mã nguồn khi chưa có văn bản chấp thuận.
# Proprietary & Confidential. Reverse engineering, decompilation and automated AI/LLM extraction or training are prohibited.
#
# Bút vẽ lên toàn màn hình (Screen Ink): logic thuần + lịch sử hoàn tác (không mở cửa sổ nào).
# Chạy: powershell -File scripts/test_screen_ink.ps1

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$dll = Join-Path $repo 'bin\Release\net10.0-windows\MinNote.dll'
if (-not (Test-Path $dll)) { Write-Error "Chưa có $dll — chạy: dotnet build MinNote.csproj -c Release"; exit 1 }

$dir = Join-Path $env:TEMP ('minnote_screenink_test_' + [Guid]::NewGuid().ToString('N'))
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
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Windows;
using System.Windows.Ink;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using MinNote.Services;
using MinNote.Views;

int fails = 0;
void Check(bool ok, string name) { Console.WriteLine((ok ? "PASS " : "FAIL ") + name); if (!ok) fails++; }
bool Near(double a, double b) => Math.Abs(a - b) <= 1e-9 * Math.Max(1, Math.Abs(b));
double[] Nums(JsonElement el) => el.EnumerateArray().Select(v => v.GetDouble()).ToArray();
List<InkSample> Samples(double[] flat) => Enumerable.Range(0, flat.Length / 3).Select(i => new InkSample(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2])).ToList();

// --- Nét mượt: đúng thuật toán bút bi của bảng viết MinNote
Check(SmoothInk.PenRadius(4, 0.5) == 2 && Math.Abs(SmoothInk.PenRadius(4, 1) - 2.9) < 1e-12, "bán kính bút bi = w/2 x (0,55 + 0,9 x lực)");
Check(SmoothInk.PressureOf(0.75f, true) == 0.75 && SmoothInk.PressureOf(0f, true) == 0.5 && SmoothInk.PressureOf(0.9f, false) == 0.5, "lực: bút thật dùng lực nhấn; chuột / ngón tay = 0,5");
Check(!SmoothInk.FarEnough(new InkSample(0, 0, .5), 0.3, 0.3) && SmoothInk.FarEnough(new InkSample(0, 0, .5), 0.4, 0.4), "bỏ điểm cách điểm trước dưới 0,5");
Check(SmoothInk.Build(new List<InkSample>(), 4, false).Mode == InkShapeMode.Empty, "không có điểm -> không vẽ gì");

// --- Nét đang vẽ: phần đã chốt không đổi khi có thêm điểm => vẽ một lần, không dựng lại cả nét mỗi khung hình
var wobble = Enumerable.Range(0, 80).Select(i => new InkSample(10 + i * 2.3 + 6 * Math.Sin(i * 0.7), 40 + 25 * Math.Sin(i * 0.31), 0.35 + 0.3 * Math.Abs(Math.Sin(i * 0.2)))).ToList();
var wobbleDiscs = SmoothInk.Discs(wobble, 6, false);
bool stableOk = true; int lastStable = 0;
for (int n = 1; n <= wobble.Count; n++)
{
    var pre = SmoothInk.Discs(wobble.Take(n).ToList(), 6, false, out int stable);
    if (stable < lastStable || stable > pre.Count) stableOk = false;
    for (int k = 0; k < stable && stableOk; k++) if (pre[k] != wobbleDiscs[k]) stableOk = false;
    lastStable = stable;
}
Check(stableOk && lastStable > wobbleDiscs.Count - 30, $"nét đang vẽ: phần đã chốt giữ nguyên khi thêm điểm ({lastStable}/{wobbleDiscs.Count})");
Check(SmoothInk.Piece(wobbleDiscs, false).Mode == InkShapeMode.Outline && SmoothInk.Piece(wobbleDiscs.Take(1).ToList(), false).Mode == InkShapeMode.Dot, "dựng từng khúc cùng quy tắc với cả nét");
string? parity = Environment.GetEnvironmentVariable("MN_INK_PARITY");
Check(parity != null && File.Exists(parity), "có số liệu đối chiếu chạy từ bảng viết");
if (parity != null && File.Exists(parity))
{
    using var doc = JsonDocument.Parse(File.ReadAllText(parity));
    foreach (var c in doc.RootElement.GetProperty("cases").EnumerateArray())
    {
        string name = c.GetProperty("name").GetString()!;
        bool isHl = c.GetProperty("highlighter").GetBoolean();
        double width = c.GetProperty("width").GetDouble();
        var raw = Samples(Nums(c.GetProperty("raw")));
        double[] want = Nums(c.GetProperty("discs"));
        var discs = SmoothInk.Discs(raw, width, isHl);
        bool same = discs.Count * 3 == want.Length && discs.Select((d, i) => Near(d.X, want[i * 3]) && Near(d.Y, want[i * 3 + 1]) && Near(d.R, want[i * 3 + 2])).All(x => x);
        Check(same, $"giống bảng viết: điểm nét '{name}' ({discs.Count} điểm)");
        var shape = SmoothInk.Build(raw, width, isHl);
        Check(shape.Mode.ToString().ToLowerInvariant() == c.GetProperty("mode").GetString(), $"giống bảng viết: kiểu vẽ '{name}' = {shape.Mode}");
        var ops = c.GetProperty("ops").EnumerateArray().ToList();
        bool opsSame = ops.Count == shape.Ops.Count && ops.Select((o, i) =>
        {
            var a = o.EnumerateArray().ToList();
            var g = shape.Ops[i];
            if (a[0].GetString()![0] != g.Kind) return false;
            return g.Kind switch
            {
                'M' or 'L' => Near(g.A, a[1].GetDouble()) && Near(g.B, a[2].GetDouble()),
                'A' => Near(g.A, a[1].GetDouble()) && Near(g.B, a[2].GetDouble()) && Near(g.C, a[3].GetDouble())
                       && Near(g.D, a[4].GetDouble()) && Near(g.E, a[5].GetDouble()) && g.Ccw == a[6].GetBoolean(),
                _ => true
            };
        }).All(x => x);
        Check(opsSame, $"giống bảng viết: viền nét '{name}' ({shape.Ops.Count} lệnh)");
    }
}

// --- Phím tắt: Ctrl+Shift+D bật/tắt, Ctrl+Shift+M đổi Vẽ/Chuột, Esc (chỉ lúc Vẽ) -> Chuột, giữ nét
Check(ScreenInkLogic.OnToggleKey(ScreenInkMode.Off) == ScreenInkMode.Draw, "tắt + Ctrl+Shift+D -> Vẽ");
Check(ScreenInkLogic.OnToggleKey(ScreenInkMode.Draw) == ScreenInkMode.Off && ScreenInkLogic.OnToggleKey(ScreenInkMode.Mouse) == ScreenInkMode.Off, "đang bật + Ctrl+Shift+D -> tắt");
Check(ScreenInkLogic.OnSwitchKey(ScreenInkMode.Draw) == ScreenInkMode.Mouse && ScreenInkLogic.OnSwitchKey(ScreenInkMode.Mouse) == ScreenInkMode.Draw, "Ctrl+Shift+M đổi Vẽ <-> Chuột");
Check(ScreenInkLogic.OnSwitchKey(ScreenInkMode.Off) == ScreenInkMode.Draw, "tắt + Ctrl+Shift+M -> bật luôn ở Vẽ");
Check(ScreenInkLogic.OnEscape(ScreenInkMode.Draw) == ScreenInkMode.Mouse && ScreenInkLogic.OnEscape(ScreenInkMode.Off) == ScreenInkMode.Off, "Esc: Vẽ -> Chuột (không mất nét)");

// --- Kiểu cửa sổ: Chuột = xuyên chuột xuống ứng dụng bên dưới; không bao giờ cướp focus
const int Layered = 0x00080000, Transparent = 0x20, ToolWindow = 0x80, NoActivate = 0x08000000;
int mouseEx = ScreenInkLogic.ExStyleFor(Layered, ScreenInkMode.Mouse);
Check((mouseEx & Transparent) != 0 && (mouseEx & Layered) != 0, "Chuột: WS_EX_TRANSPARENT, giữ layered");
int drawEx = ScreenInkLogic.ExStyleFor(Layered | Transparent, ScreenInkMode.Draw);
Check((drawEx & Transparent) == 0, "Vẽ: bỏ xuyên chuột");
Check((drawEx & ToolWindow) != 0 && (drawEx & NoActivate) != 0, "không hiện Alt+Tab, không cướp focus (PowerPoint vẫn nhận phím chuyển slide)");

// --- Bút laser: giữ rõ rồi mờ dần
Check(ScreenInkLogic.LaserAlpha(0) == 255 && ScreenInkLogic.LaserAlpha(ScreenInkLogic.LaserHoldMs) == 255, "laser giữ rõ lúc vừa nhấc bút");
Check(Math.Abs(ScreenInkLogic.LaserAlpha(ScreenInkLogic.LaserHoldMs + ScreenInkLogic.LaserFadeMs / 2) - 128) <= 1, "laser mờ 50% giữa chừng");
Check(ScreenInkLogic.LaserAlpha(ScreenInkLogic.LaserHoldMs + ScreenInkLogic.LaserFadeMs) == 0 && ScreenInkLogic.LaserAlpha(1e6) == 0, "laser biến mất");

// --- Hình: mũi tên, khung, đường thẳng
var arr = ScreenInkLogic.ArrowPoints(new Point(0, 0), new Point(100, 0), 4);
Check(arr.Length == 5 && arr[1] == new Point(100, 0) && arr[3] == arr[1], "mũi tên: 5 điểm, mũi nhọn tại điểm thả");
Check(Math.Abs(arr[2].Y + arr[4].Y) < 1e-9 && Math.Abs(arr[2].X - arr[4].X) < 1e-9 && arr[2].X < 100, "hai cánh đối xứng, quay về phía đuôi");
Check(Math.Abs((arr[2] - arr[1]).Length - 16) < 1e-6, "cánh dài 4 × cỡ nét");
var shortArr = ScreenInkLogic.ArrowPoints(new Point(0, 0), new Point(10, 0), 4);
Check(Math.Abs((shortArr[2] - shortArr[1]).Length - 4.5) < 1e-6, "mũi tên ngắn: cánh không quá 45% thân");
Check(ScreenInkLogic.ArrowPoints(new Point(5, 5), new Point(5, 5), 4).Length == 2, "chạm không kéo -> không vẽ cánh");
var rect = ScreenInkLogic.RectPoints(new Point(10, 20), new Point(110, 70));
Check(rect.Length == 5 && rect[0] == rect[4] && rect[1] == new Point(110, 20) && rect[2] == new Point(110, 70), "khung: đường kín 5 điểm");
Check(ScreenInkLogic.ShapePoints(ScreenInkTool.Line, new Point(1, 2), new Point(3, 4), 3).Length == 2, "đường thẳng: 2 điểm");
Check(ScreenInkLogic.IsShape(ScreenInkTool.Arrow) && ScreenInkLogic.IsShape(ScreenInkTool.Rect) && !ScreenInkLogic.IsShape(ScreenInkTool.Pen), "phân biệt công cụ hình / nét tay");

// --- Thuộc tính nét
var pen = ScreenInkLogic.AttributesFor(ScreenInkTool.Pen, Colors.Red, 3);
var hl = ScreenInkLogic.AttributesFor(ScreenInkTool.Highlighter, Colors.Yellow, 6);
var las = ScreenInkLogic.AttributesFor(ScreenInkTool.Laser, Colors.Red, 3);
var shp = ScreenInkLogic.AttributesFor(ScreenInkTool.Arrow, Colors.Blue, 3);
Check(!pen.IsHighlighter && pen.IgnorePressure && SmoothInkStroke.WidthOf(pen) == 3 && pen.Width >= 3 * 1.45 - 1e-9 && pen.Color == Colors.Red && !ScreenInkLogic.IsLaser(pen), "bút: cỡ 3, khung bao đủ lúc nhấn mạnh, đúng màu");
Check(hl.IsHighlighter && SmoothInkStroke.WidthOf(hl) == 12 && hl.Width == 12, "dạ quang: trong, đầu tròn gấp đôi cỡ");
Check(ScreenInkLogic.IsLaser(las) && SmoothInkStroke.WidthOf(las) == 3, "laser mang dấu để tự mờ và không vào lịch sử");
Check(ScreenInkLogic.IsFreehand(ScreenInkTool.Pen) && ScreenInkLogic.IsFreehand(ScreenInkTool.Highlighter) && ScreenInkLogic.IsFreehand(ScreenInkTool.Laser)
      && !ScreenInkLogic.IsFreehand(ScreenInkTool.Eraser) && !ScreenInkLogic.IsFreehand(ScreenInkTool.Arrow), "bút / dạ quang / laser vẽ bằng thuật toán bảng viết");
Check(!shp.FitToCurve && shp.IgnorePressure, "hình: không làm tròn góc, nét đều");

// --- Vị trí thanh công cụ, màn hình dưới con trỏ, tên ảnh chụp
var laptop = new MonitorBounds((IntPtr)1, 0, 0, 1920, 1080, true);
var tv = new MonitorBounds((IntPtr)2, 1920, 0, 2560, 1440, false);
Check(ScreenInkLogic.ToolbarPosition(tv, 560, 16) == (1920 + 1000, 16), "thanh công cụ: giữa cạnh trên màn hình");
Check(ScreenInkLogic.ToolbarPosition(new MonitorBounds((IntPtr)3, -400, 0, 400, 300, false), 560, 16) == (-400, 16), "màn hẹp hơn thanh -> sát mép trái");
Check(ScreenInkLogic.MonitorAt(new[] { laptop, tv }, 2000, 10) == tv && ScreenInkLogic.MonitorAt(new[] { laptop, tv }, -5, 0) == null, "tìm màn hình dưới một điểm");
Check(ScreenInkLogic.SnapshotFileName(new DateTime(2026, 12, 11, 16, 5, 9)) == "Ve-man-hinh-20261211-160509.png", "tên ảnh chụp");

// --- Lịch sử hoàn tác (WPF: luồng STA)
Exception? staError = null;
var sta = new Thread(() =>
{
    try
    {
        Stroke Mk(DrawingAttributes da) => new Stroke(new StylusPointCollection(new[] { new StylusPoint(0, 0), new StylusPoint(5, 5) }), da.Clone());
        var sc = new StrokeCollection();
        var sc2 = new StrokeCollection(); // màn hình thứ hai
        var h = new ScreenInkHistory();
        h.Track(sc);
        h.Track(sc2);
        var s1 = Mk(pen); sc.Add(s1);
        var s2 = Mk(pen); sc.Add(s2);
        Check(h.Count == 2, "2 nét = 2 bước hoàn tác");
        sc.Remove(s1);
        Check(h.Count == 3, "tẩy 1 nét = 1 bước");
        Check(h.Undo() && sc.Contains(s1) && sc.Count == 2, "hoàn tác tẩy: nét quay lại");
        var t1 = Mk(pen); sc2.Add(t1);
        Check(h.Count == 3, "nét trên màn hình thứ hai chung lịch sử");
        h.Group(() => { sc.Clear(); sc2.Clear(); });
        Check(sc.Count == 0 && sc2.Count == 0 && h.Count == 4, "xoá hết mọi màn hình = 1 bước");
        Check(h.Undo() && sc.Count == 2 && sc2.Count == 1, "hoàn tác xoá hết: nét mọi màn hình quay lại");
        Check(h.Undo() && sc2.Count == 0 && sc.Count == 2, "hoàn tác theo đúng thứ tự giữa các màn hình");
        Check(h.Undo() && !sc.Contains(s2) && sc.Count == 1, "hoàn tác nét vừa vẽ");
        var lz = Mk(las); sc.Add(lz); sc.Remove(lz);
        Check(h.Count == 1, "laser không vào lịch sử");
        Check(h.Undo() && !h.Undo(), "hết bước -> Undo trả false");
        for (int i = 0; i < 250; i++) sc.Add(Mk(pen));
        Check(h.Count == ScreenInkHistory.MaxSteps, "giữ tối đa 200 bước");
        h.Reset();
        Check(h.Count == 0 && !h.Undo(), "Reset xoá lịch sử");

        // --- Vẽ thật ra điểm ảnh: viền nét có đầu tròn ra phía ngoài
        var line = Enumerable.Range(0, 41).Select(i => new InkSample(20 + i * 4, 50, 0.3 + 0.015 * i)).ToList();
        var dv = new DrawingVisual();
        using (var dc = dv.RenderOpen()) SmoothInk.Render(dc, SmoothInk.Build(line, 10, false), Brushes.Black);
        var rtb = new RenderTargetBitmap(220, 100, 96, 96, PixelFormats.Pbgra32);
        rtb.Render(dv);
        byte Alpha(int x, int y) { var px = new byte[4]; rtb.CopyPixels(new Int32Rect(x, y, 1, 1), px, 4, 0); return px[3]; }
        Check(Alpha(100, 50) > 200, "vẽ: giữa nét kín màu");
        Check(Alpha(17, 50) > 200 && Alpha(183, 50) > 200, "vẽ: hai đầu nét tròn ra phía ngoài");
        Check(Alpha(100, 63) == 0 && Alpha(8, 50) == 0 && Alpha(195, 50) == 0, "vẽ: ngoài nét trong suốt");

        // --- Nét mượt trong InkCanvas: nhân bản / tẩy cắt vẫn giữ kiểu, khung bao đủ
        var ss = new SmoothInkStroke(new StylusPointCollection(line.Select(p => new StylusPoint(p.X, p.Y, (float)p.P))), ScreenInkLogic.AttributesFor(ScreenInkTool.Pen, Colors.Red, 4));
        Check(ss.StylusPoints[0].PressureFactor == 0.3f, "nét lưu lực nhấn gốc");
        Check(ss.Clone() is SmoothInkStroke cl && SmoothInkStroke.WidthOf(cl.DrawingAttributes) == 4, "nhân bản giữ kiểu nét mượt và cỡ");
        var parts = ss.GetEraseResult(new[] { new Point(100, 50) }, new EllipseStylusShape(8, 8));
        Check(parts.Count == 2 && parts.All(p => p is SmoothInkStroke), "tẩy giữa nét: hai nửa vẫn là nét mượt");
        var bb = ss.GetBounds();
        Check(bb.Left <= 20 - 2.9 && bb.Right >= 180 + 2.9 && bb.Top <= 50 - 2.9, "khung bao phủ hết nét kể cả lúc nhấn mạnh");
        var dv2 = new DrawingVisual();
        using (var dc2 = dv2.RenderOpen()) ss.Draw(dc2);
        Check(dv2.ContentBounds.Width > 150, "nét mượt tự vẽ bằng thuật toán bảng viết");

        // --- Nét dài đang vẽ: mỗi khung hình chỉ vẽ lại đoạn đuôi; ghép các khúc đã chốt không lộ đường nối
        var longStroke = Enumerable.Range(0, 1500).Select(i => new InkSample(30 + i * 0.25 + 18 * Math.Sin(i * 0.05), 60 + 40 * Math.Sin(i * 0.013) + 15 * Math.Cos(i * 0.07), 0.3 + 0.5 * Math.Abs(Math.Sin(i * 0.01)))).ToList();
        var pv = new SmoothInkPreview(Colors.Black, 8, false);
        foreach (var smp in longStroke) { pv.Add(smp); if (pv.Samples.Count % 7 == 0) pv.Flush(); }
        pv.Flush();
        int allDiscs = SmoothInk.Discs(pv.Samples, 8, false).Count;
        Check(pv.TailDiscCount <= 2 * SmoothInkPreview.ChunkDiscs + 40 && allDiscs > 1000, $"nét dài: mỗi khung chỉ vẽ lại đoạn đuôi ({pv.TailDiscCount}/{allDiscs} điểm)");
        pv.Measure(new Size(460, 130));
        pv.Arrange(new Rect(0, 0, 460, 130));
        var rLive = new RenderTargetBitmap(460, 130, 96, 96, PixelFormats.Pbgra32);
        rLive.Render(pv);
        var dvDone = new DrawingVisual();
        using (var dcd = dvDone.RenderOpen()) SmoothInk.Render(dcd, SmoothInk.Build(pv.Samples, 8, false), Brushes.Black);
        var rDone = new RenderTargetBitmap(460, 130, 96, 96, PixelFormats.Pbgra32);
        rDone.Render(dvDone);
        var aLive = new byte[460 * 130 * 4]; var aDone = new byte[460 * 130 * 4];
        rLive.CopyPixels(aLive, 460 * 4, 0); rDone.CopyPixels(aDone, 460 * 4, 0);
        int inkPx = 0, diffPx = 0;
        for (int k = 3; k < aDone.Length; k += 4) { if (aDone[k] > 128) inkPx++; if (Math.Abs(aLive[k] - aDone[k]) > 128) diffPx++; }
        Check(inkPx > 3000 && diffPx <= inkPx / 200, $"nét đang vẽ trùng nét sau khi nhấc bút (lệch {diffPx}/{inkPx} điểm ảnh)");
    }
    catch (Exception ex) { staError = ex; }
});
sta.SetApartmentState(ApartmentState.STA);
sta.Start();
sta.Join();
Check(staError == null, "lịch sử chạy không lỗi " + staError);

Console.WriteLine(fails == 0 ? "ALL PASSED" : $"{fails} FAILED");
return fails == 0 ? 0 : 1;
'@
Set-Content -Path (Join-Path $dir 'Program.cs') -Value $program -Encoding utf8

try {
    # Số liệu đối chiếu: chạy chính các hàm dựng nét của bảng viết (index-*.js)
    $parityJson = Join-Path $dir 'parity.json'
    node (Join-Path $PSScriptRoot 'screen_ink_parity.js') $parityJson
    if ($LASTEXITCODE -ne 0) { Write-Host 'FAIL không chạy được screen_ink_parity.js'; exit 1 }
    $env:MN_INK_PARITY = $parityJson
    dotnet run --project (Join-Path $dir 'T.csproj') -v quiet
    $code = $LASTEXITCODE
} finally {
    Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
}
exit $code
# DM-COPYRIGHT-CORE: DoMiinhMath
