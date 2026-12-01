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

// ShowsSnapshot: menu đè vùng viết ⇒ TV giữ ảnh sạch; chưa có ảnh / không có vùng viết ⇒ không đóng băng
Check(ProjectorController.ShowsSnapshot(true, true, true), "đóng băng khi có ảnh sạch");
Check(!ProjectorController.ShowsSnapshot(true, false, true), "chưa có ảnh -> chiếu trực tiếp");
Check(!ProjectorController.ShowsSnapshot(false, true, true), "hết lớp phủ -> chiếu trực tiếp");
Check(!ProjectorController.ShowsSnapshot(true, true, false), "không có vùng viết -> không đóng băng");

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
