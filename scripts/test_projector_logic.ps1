# DM-COPYRIGHT-OWNER: DoMiinhMath
# Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
# TDM-Reservation: 1
# Nghiêm cấm sao chép, phân phối lại, dịch ngược hoặc dùng AI/LLM trích xuất/huấn luyện khi chưa có văn bản chấp thuận của Đỗ Miinh Math.
# Proprietary: reverse engineering, decompilation and automated AI/LLM extraction or training are prohibited.
#
# Kiểm thử tự chạy cho logic thuần của Màn hình trình chiếu (ProjectorController.FitRect,
# DisplayTopologyService.HasSharedSource / PickProjectorMonitor).
# Dự án thử tạm nằm trong %TEMP% (KHÔNG đặt .cs trong repo vì MinNote.csproj biên dịch mọi *.cs).
# Chạy: powershell -File scripts/test_projector_logic.ps1   (cần build Release trước)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$dll = Join-Path $repo 'bin\Release\net10.0-windows\MinNote.dll'
if (-not (Test-Path $dll)) { Write-Error "Chưa có $dll — chạy: dotnet build MinNote.csproj -c Release"; exit 1 }

$dir = Join-Path $env:TEMP ('minnote_projector_test_' + [Guid]::NewGuid().ToString('N'))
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
using System.Linq;
using MinNote.Services;
using MinNote.Views;

int fails = 0;
void Check(bool ok, string name) { Console.WriteLine((ok ? "PASS " : "FAIL ") + name); if (!ok) fails++; }

// FitRect: giữ tỉ lệ, căn giữa, viền đen
Check(ProjectorController.FitRect(1600, 900, 1920, 1080) == (0, 0, 1920, 1080), "16:9 -> 16:9 lấp đầy");
Check(ProjectorController.FitRect(1000, 1000, 1920, 1080) == (420, 0, 1080, 1080), "vuông -> viền trái/phải");
Check(ProjectorController.FitRect(2000, 500, 1920, 1080) == (0, 300, 1920, 480), "rất rộng -> viền trên/dưới");
Check(ProjectorController.FitRect(0, 500, 1920, 1080) == (0, 0, 1920, 1080), "nguồn rỗng -> không chia 0");

// HasSharedSource: Nhân bản = 2 đường hình chung 1 nguồn
Check(DisplayTopologyService.HasSharedSource(new[] { (1u, 0, 0u), (1u, 0, 0u) }), "Nhân bản phát hiện");
Check(!DisplayTopologyService.HasSharedSource(new[] { (1u, 0, 0u), (1u, 0, 1u) }), "Mở rộng không bị nhận nhầm");
Check(!DisplayTopologyService.HasSharedSource(new[] { (1u, 0, 0u) }), "1 màn hình");

// PickProjectorMonitor: chọn màn hình khác màn hình chính đang chứa MinNote
var laptop = new MonitorBounds((IntPtr)1, 0, 0, 1920, 1080, true);
var tv = new MonitorBounds((IntPtr)2, 1920, 0, 3840, 2160, false);
Check(DisplayTopologyService.PickProjectorMonitor(new[] { laptop, tv }, laptop.Handle) == tv, "chọn TV");
Check(DisplayTopologyService.PickProjectorMonitor(new[] { laptop, tv }, tv.Handle) == laptop, "MinNote trên TV -> chiếu sang laptop");
Check(DisplayTopologyService.PickProjectorMonitor(new[] { laptop }, laptop.Handle) == null, "1 màn hình -> không mở");

// DominantColor: màu giấy thắng đường kẻ ô / nét chữ lẻ tẻ; bỏ điểm lỗi CLR_INVALID
Check(ProjectorController.DominantColor(new uint[] { 0xFFFFFF, 0xE0C0A0, 0xFFFFFF, 0x000000, 0xFFFFFF }) == 0xFFFFFF, "màu giấy trắng thắng");
Check(ProjectorController.DominantColor(new uint[] { 0xFFFFFFFF, 0x202020, 0xFFFFFFFF }) == 0x202020, "bỏ điểm lỗi");
Check(ProjectorController.DominantColor(Array.Empty<uint>()) == 0xFFFFFFFF, "không có mẫu -> CLR_INVALID");

// MapCursor: đầu bút (hotspot) trên TV trùng đúng vị trí tương ứng trên vùng viết
var srcR = (X: 100, Y: 200, W: 1000, H: 500);
var dstR = (X: 2000, Y: 100, W: 2000, H: 1000);
Check(ProjectorCursorOverlay.MapCursor(600, 450, srcR, dstR, 2.0, 2.0, 4, 30, 32, 32) == (2992, 540, 64, 64), "x2: hotspot đúng chỗ, con trỏ to gấp đôi");
Check(ProjectorCursorOverlay.MapCursor(100, 200, srcR, dstR, 0.5, 0.75, 0, 0, 32, 32) == (2000, 100, 24, 24), "thu nhỏ: con trỏ không nhỏ hơn 75%");

// GetDisplayMode: đọc được độ phân giải & tần số quét thật của màn hình chính (DEVMODE marshal đúng)
var mons = DisplayTopologyService.GetMonitors();
var primary = mons.First(m => m.IsPrimary);
var mode = DisplayTopologyService.GetDisplayMode(primary.Handle);
Console.WriteLine($"     màn hình chính: {mode?.Width}x{mode?.Height} @ {mode?.Hz} Hz");
Check(mode is { Hz: >= 24 and <= 500 } && Math.Abs((double)mode.Value.Width / mode.Value.Height - (double)primary.Width / primary.Height) < 0.01, "GetDisplayMode khớp màn hình chính (cùng tỉ lệ; tiến trình test không DPI-aware)");

// PickSmoothMode: TV 4K 30 Hz ⇒ ưu tiên 1920×1080 60 Hz; đã mượt / không có chế độ phù hợp ⇒ null
var tvModes = new[] { (3840, 2160, 30), (3840, 2160, 24), (2560, 1440, 60), (1920, 1080, 60), (1920, 1080, 50), (1280, 720, 60), (1024, 768, 60), (1920, 1080, 120) };
var realModes = DisplayTopologyService.ListModes(primary.Handle);
Console.WriteLine($"     màn hình chính hỗ trợ {realModes.Count} chế độ");
Check(realModes.Count > 0 && mode is { } cur && realModes.Contains(cur), "ListModes đọc được chế độ thật, có chế độ hiện tại");
Check(DisplayTopologyService.PickSmoothMode((3840, 2160, 30), tvModes) == (1920, 1080, 60), "4K30 -> 1080p60");
Check(DisplayTopologyService.PickSmoothMode((3840, 2160, 60), tvModes) == null, "đã 60 Hz -> giữ nguyên");
Check(DisplayTopologyService.PickSmoothMode((3840, 2160, 30), new[] { (3840, 2160, 30), (1024, 768, 60) }) == null, "không có chế độ cùng tỉ lệ -> null");
Check(DisplayTopologyService.PickSmoothMode((2560, 1080, 30), new[] { (2560, 1080, 60), (1920, 1080, 60) }) == (2560, 1080, 60), "màn siêu rộng giữ tỉ lệ 21:9");

// Decide: TV hiện gì — không bao giờ chiếu trực tiếp khi menu/Thư viện đang đè vùng viết
Check(ProjectorController.Decide(false, false, false, true) == ProjectorContent.Live, "bảng sạch -> chiếu trực tiếp");
Check(ProjectorController.Decide(false, true, true, true) == ProjectorContent.Still, "menu đè + có ảnh sạch -> giữ ảnh sạch");
Check(ProjectorController.Decide(false, true, false, true) == ProjectorContent.Blank, "menu đè + chưa có ảnh (mở app vào Thư viện) -> màn đen, không lộ giao diện");
Check(ProjectorController.Decide(false, false, true, false) == ProjectorContent.Blank, "không có vùng viết -> màn đen");
Check(ProjectorController.Decide(true, false, true, true) == ProjectorContent.Blank, "Màn đen thắng mọi trạng thái");

// Bảng "Màn hình phụ": góc dưới-phải vùng làm việc; né TV giả lập; tỉ lệ TV hợp lý
var work = new System.Windows.Rect(0, 0, 1920, 1040);
var panel = new System.Windows.Size(340, 300);
Check(PresenterMonitor.PlacePanel(work, panel, null, 16) == new System.Windows.Point(1564, 724), "mặc định góc dưới-phải");
Check(PresenterMonitor.PlacePanel(work, panel, new System.Windows.Rect(1920, 0, 1920, 1080), 16) == new System.Windows.Point(1564, 724), "TV thật ở màn khác -> vẫn dưới-phải");
Check(PresenterMonitor.PlacePanel(work, panel, new System.Windows.Rect(960, 540, 960, 540), 16) == new System.Windows.Point(16, 724), "TV giả lập đè góc phải -> sang dưới-trái");
Check(PresenterMonitor.ScreenHeight(314, 16.0 / 9.0) == 177, "khung xem trước 16:9");
Check(PresenterMonitor.ClampAspect(double.NaN) == 16.0 / 9.0 && PresenterMonitor.ClampAspect(10) == 2.4, "tỉ lệ lỗi / siêu rộng được kẹp");

// Bảng thu nhỏ (Để sau / Thu nhỏ) luôn còn một nút bấm nhanh để chiếu / bật lại hình — không bao giờ mất hết nút
Check(PresenterMonitor.Look(false, false, true) is { Quick: "▶  Chiếu", Body: false, Title: "CHƯA CHIẾU" }, "thu nhỏ khi chưa chiếu -> nút ▶ Chiếu");
Check(PresenterMonitor.Look(true, true, true) is { Quick: "Bật lại hình", Title: "MÀN ĐEN" }, "thu nhỏ khi màn đen -> nút Bật lại hình");
Check(PresenterMonitor.Look(true, false, true) is { Quick: "Màn đen", Title: "ĐANG CHIẾU" }, "thu nhỏ khi đang chiếu -> nút Màn đen");
Check(PresenterMonitor.Look(true, false, false) is { Quick: "", Body: true, Primary: "Màn đen", Secondary: "■  Dừng chiếu" }, "mở rộng -> đủ nút, không có nút bấm nhanh");
Check(PresenterMonitor.Look(false, true, false) is { Title: "CHƯA CHIẾU", Primary: "▶  Bắt đầu chiếu" }, "chưa chiếu thì bỏ qua cờ màn đen");
Check(new[] { false, true }.SelectMany(p => new[] { false, true }.SelectMany(b => new[] { false, true }.Select(c => PresenterMonitor.Look(p, b, c))))
    .All(l => l.Body ? l.Primary.Length > 0 : l.Quick.Length > 0), "mọi trạng thái đều còn nút để chiếu / bật lại hình");

// Màn đen: logo MinNote chạy vòng vòng (dội 4 cạnh TV) — tầm chạy đúng, không chia 0, dọc/ngang lệch nhịp để đi khắp màn
var bounce = ProjectorIdleLogo.Plan(2560, 1440, 400, 450);
Check(bounce.RangeX == 2160 && bounce.RangeY == 990, "logo màn đen: chạy hết bề ngang / bề dọc TV, không lọt ra ngoài");
Check(bounce.SecondsX > 5 && bounce.SecondsX < 30 && bounce.SecondsY > 3, "logo màn đen: chạy chậm, dịu mắt (vài giây mỗi lượt)");
Check(Math.Abs(bounce.RangeX / bounce.SecondsX - bounce.RangeY / bounce.SecondsY) > 1, "logo màn đen: tốc độ dọc khác ngang -> không lặp mãi một đường chéo");
var tiny = ProjectorIdleLogo.Plan(100, 80, 400, 450);
Check(tiny.RangeX == 0 && tiny.RangeY == 0 && tiny.SecondsX >= 1 && tiny.SecondsY >= 1, "logo màn đen: TV nhỏ hơn logo / số đo hỏng -> đứng yên, không chia 0");

string? logoError = null;
var logoSta = new System.Threading.Thread(() =>
{
    try
    {
        var idle = new ProjectorIdleLogo(_ => { });
        var host = new System.Windows.Window { Width = 640, Height = 360, Left = -2000, Top = 40, ShowActivated = false, ShowInTaskbar = false,
            WindowStyle = System.Windows.WindowStyle.None, ResizeMode = System.Windows.ResizeMode.NoResize, Content = idle.Surface };
        host.Show();
        host.UpdateLayout();
        Check(idle.Logo != null && idle.Surface.Visibility != System.Windows.Visibility.Visible && !idle.IsAnimating, "logo màn đen: nạp được logo MinNote, chưa bật thì ẩn và không chạy");
        idle.SetActive(true);
        host.UpdateLayout();
        Check(idle.Surface.Visibility == System.Windows.Visibility.Visible && idle.IsAnimating, "logo màn đen: bật Màn đen -> logo hiện và chạy");
        // TV 640x360: logo 79 px + khoảng 4 + dòng chữ 24 ⇒ chạm đủ bốn mép (trước đây dùng nhầm cỡ ảnh gốc 256 px nên quay đầu sớm)
        Check(idle.Current.RangeX == 561 && idle.Current.RangeY == 253, $"logo màn đen: chạy tới sát mép TV (tầm {idle.Current.RangeX}x{idle.Current.RangeY}, cần 561x253)");
        idle.SetActive(false);
        Check(idle.Surface.Visibility != System.Windows.Visibility.Visible && !idle.IsAnimating, "logo màn đen: tắt Màn đen -> logo ẩn, dừng chạy (không tốn CPU)");
        host.Close();
    }
    catch (Exception ex) { logoError = ex.ToString(); }
});
logoSta.SetApartmentState(System.Threading.ApartmentState.STA);
logoSta.Start();
logoSta.Join();
Check(logoError == null, "logo màn đen chạy không lỗi" + (logoError == null ? "" : ": " + logoError));

// Giao diện thật: bấm "Để sau" ⇒ bảng KHÔNG đóng hẳn mà thu thành thanh nhỏ còn nút ▶ Chiếu (trước đây mất hết nút)
string? uiError = null;
var sta = new System.Threading.Thread(() =>
{
    try
    {
        var owner = new System.Windows.Window { Width = 160, Height = 90, Left = 40, Top = 40, ShowActivated = false, ShowInTaskbar = false,
            WindowStyle = System.Windows.WindowStyle.None, Title = "T-owner" };
        owner.Show();
        var pm = new PresenterMonitor(owner, _ => { });
        int starts = 0, blacks = 0;
        pm.StartRequested += () => starts++;
        pm.BlackoutToggled += () => blacks++;
        System.Collections.Generic.IEnumerable<System.Windows.Controls.Button> Buttons(System.Windows.DependencyObject d)
        {
            if (d is System.Windows.Controls.Button b) yield return b;
            for (int i = 0; i < System.Windows.Media.VisualTreeHelper.GetChildrenCount(d); i++)
                foreach (var x in Buttons(System.Windows.Media.VisualTreeHelper.GetChild(d, i))) yield return x;
        }
        bool Shown(System.Windows.FrameworkElement e)
        {
            for (System.Windows.DependencyObject? d = e; d != null; d = System.Windows.Media.VisualTreeHelper.GetParent(d))
                if (d is System.Windows.UIElement u && u.Visibility != System.Windows.Visibility.Visible) return false;
            return true;
        }
        System.Windows.Window? Panel() => owner.OwnedWindows.Cast<System.Windows.Window>().FirstOrDefault(w => w.Title == "MinNote — Màn hình phụ");
        System.Windows.Controls.Button? Btn(string text)
        {
            var w = Panel();
            if (w == null) return null;
            w.UpdateLayout();
            return Buttons(w).FirstOrDefault(b => Shown(b) && (b.Content as string)?.Contains(text, StringComparison.Ordinal) == true);
        }
        System.Windows.Controls.Button? Corner(string tip)
        {
            var w = Panel();
            return w == null ? null : Buttons(w).FirstOrDefault(b => Shown(b) && (b.ToolTip as string)?.StartsWith(tip, StringComparison.Ordinal) == true);
        }
        void Click(System.Windows.Controls.Button? b) =>
            b?.RaiseEvent(new System.Windows.RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent));

        pm.Show(false, false, "TV", 16.0 / 9.0, System.Windows.Int32Rect.Empty);
        Check(Btn("Bắt đầu chiếu") != null && Btn("Để sau") != null, "UI: bảng mở ra có Bắt đầu chiếu / Để sau");
        Click(Btn("Để sau"));
        Check(pm.IsShown && Panel() != null && Btn("Chiếu") != null && Btn("Bắt đầu chiếu") == null, "UI: Để sau -> bảng thu nhỏ, vẫn còn nút ▶ Chiếu");
        pm.Show(false, false, "TV", 16.0 / 9.0, System.Windows.Int32Rect.Empty); // đổi cấu hình màn hình ⇒ controller gọi lại Show
        Check(Btn("Chiếu") != null && Btn("Bắt đầu chiếu") == null, "UI: cập nhật lại bảng vẫn giữ thanh thu nhỏ");
        Click(Btn("Chiếu"));
        Check(starts == 1, "UI: bấm ▶ Chiếu trên thanh thu nhỏ -> bắt đầu chiếu");
        pm.Show(true, true, "TV", 16.0 / 9.0, System.Windows.Int32Rect.Empty);
        Check(Btn("Bật lại hình") != null && Btn("Dừng chiếu") == null, "UI: thanh thu nhỏ khi màn đen -> có nút Bật lại hình");
        Click(Btn("Bật lại hình"));
        Check(blacks == 1, "UI: bấm Bật lại hình trên thanh thu nhỏ -> tắt màn đen");
        Click(Corner("Mở rộng"));
        Check(Btn("Dừng chiếu") != null && Btn("Bật lại hình") != null, "UI: mở rộng lại -> đủ nút Bật lại hình / Dừng chiếu");
        Click(Corner("Thu nhỏ"));
        Check(Btn("Dừng chiếu") == null && Btn("Bật lại hình") != null, "UI: nút góc Thu nhỏ khi đang chiếu -> còn nút bấm nhanh");
        pm.Dispose();
        owner.Close();
    }
    catch (Exception ex) { uiError = ex.ToString(); }
});
sta.SetApartmentState(System.Threading.ApartmentState.STA);
sta.Start();
sta.Join();
Check(uiError == null, "UI bảng màn hình phụ chạy không lỗi" + (uiError == null ? "" : ": " + uiError));

// Dải trang liền mạch trên/dưới: vùng viết 1126×595 px CSS lên TV 960×600 (FitRect ⇒ hình 960×507 tại y=46), ảnh dải 125 px CSS
static bool Near(double a, double b) => Math.Abs(a - b) < 1e-6;
var fit = ProjectorController.FitRect(1126, 595, 960, 600);
Check(fit == (0, 46, 960, 507), "FitRect vùng 1126x595 lên TV 960x600");
var (bt, btv, bb, bbv) = ProjectorBands.Layout(0, 46, 960, 507, 600, 1126, 125);
double full = 125.0 * 960 / 1126;
Check(bt == new System.Windows.Rect(0, 0, 960, 46) && bb == new System.Windows.Rect(0, 553, 960, 47), "hai dải phủ kín phần trống trên/dưới, khít mép hình");
Check(Near(btv.Bottom, 1) && Near(btv.Height, 46 / full) && Near(bbv.Top, 0) && Near(bbv.Height, 47 / full), "dải trên lấy đáy ảnh, dải dưới lấy đỉnh ảnh (sát vùng viết)");
var (gt, gtv, _, _) = ProjectorBands.Layout(0, 200, 960, 200, 600, 1126, 125);
Check(Near(gt.Top, 200 - full) && Near(gt.Height, full) && gtv == new System.Windows.Rect(0, 0, 1, 1), "khoảng trống cao hơn ảnh dải -> dùng cả ảnh, phần thừa để màu giấy");
var (st, _, sb, _) = ProjectorBands.Layout(100, 0, 760, 600, 600, 900, 0);
Check(st.IsEmpty && sb.IsEmpty, "TV rộng hơn vùng viết (dải hai bên) / không có ảnh -> không vẽ dải");
var (zt, _, zb, _) = ProjectorBands.Layout(0, 46, 0, 507, 600, 1126, 125);
Check(zt.IsEmpty && zb.IsEmpty, "số đo hỏng -> không vẽ dải");
Check(ProjectorBands.Decode("data:image/jpeg;base64,AAAA", _ => { }) == null && ProjectorBands.Decode("data:image/png;base64,@@@", _ => { }) == null && ProjectorBands.Decode(null, _ => { }) == null, "ảnh dải sai định dạng / hỏng -> null");

// Live: cửa sổ khác đè vùng viết ⇒ lấy hình từ chính cửa sổ app (không lộ thứ bên ngoài)
Check(LiveStageCapture.Overlaps(500, 300, 1500, 900, 71, 43, 1126, 583), "cửa sổ khác đè giữa vùng viết -> bị che");
Check(!LiveStageCapture.Overlaps(1197, 0, 1920, 1200, 71, 43, 1126, 583), "cửa sổ sát mép phải vùng viết (chạm mép) -> không che");
Check(!LiveStageCapture.Overlaps(0, 626, 1920, 680, 71, 43, 1126, 583) && !LiveStageCapture.Overlaps(800, 300, 800, 900, 71, 43, 1126, 583), "nằm dưới vùng viết / cửa sổ rộng 0 -> không che");
Check(LiveStageCapture.Inside(71, 43, 1126, 583, 0, 0, 1920, 1200) && !LiveStageCapture.Inside(-20, 43, 1126, 583, 0, 0, 1920, 1200) && !LiveStageCapture.Inside(900, 700, 1126, 583, 0, 0, 1920, 1200), "vùng viết lọt ra ngoài màn hình -> coi như bị che");
Check(LiveStageCapture.ClipSpan(11, 1942, 1126) == (0, 11, 1126), "cửa sổ phóng to lệch -11 px: cắt đúng chỗ trong ảnh PrintWindow");
Check(LiveStageCapture.ClipSpan(-5, 1942, 1126) == (5, 0, 1121) && LiveStageCapture.ClipSpan(1900, 1942, 100) == (0, 1900, 42), "vùng thò ra ngoài cửa sổ app -> chỉ chép phần chung");
Check(LiveStageCapture.ClipSpan(3000, 1942, 100) == (0, 0, 0) && LiveStageCapture.ClipSpan(0, 0, 100) == (0, 0, 0), "không có phần chung / nguồn rỗng -> không chép");
Check(!LiveStageCapture.IsCovered(IntPtr.Zero, 0, 0, 100, 100) && !LiveStageCapture.CursorOverApp(IntPtr.Zero), "không có cửa sổ app -> không đụng tới");

Console.WriteLine(fails == 0 ? "ALL PASSED" : $"{fails} FAILED");
return fails == 0 ? 0 : 1;
'@
Set-Content -Path (Join-Path $dir 'Program.cs') -Value $program -Encoding utf8

try {
    dotnet run --project (Join-Path $dir 'T.csproj') -v quiet
    $code = $LASTEXITCODE
} finally {
    Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
}
exit $code
# DM-COPYRIGHT-CORE: DoMiinhMath
