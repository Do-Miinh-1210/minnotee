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
using System.Linq;
using System.Runtime.InteropServices;

namespace MinNote.Services
{
    /// <summary>Một màn hình vật lý (toạ độ pixel thật, tiến trình Per-Monitor V2).</summary>
    public sealed record MonitorBounds(IntPtr Handle, int Left, int Top, int Width, int Height, bool IsPrimary)
    {
        public long Area => (long)Width * Height;
    }

    /// <summary>
    /// Dò bố cục màn hình: liệt kê màn hình, phát hiện chế độ Nhân bản (Duplicate) khi cắm TV/máy chiếu,
    /// và chuyển sang Mở rộng (Extend) khi người dùng đồng ý.
    /// </summary>
    public static class DisplayTopologyService
    {
        private const uint QDC_ONLY_ACTIVE_PATHS = 0x2;
        private const uint SDC_TOPOLOGY_EXTEND = 0x4;
        private const uint SDC_APPLY = 0x80;
        private const uint MONITORINFOF_PRIMARY = 0x1;
        private const uint MONITOR_DEFAULTTONEAREST = 0x2;
        private const int ERROR_SUCCESS = 0;

        [StructLayout(LayoutKind.Explicit, Size = 72)]
        private struct PathInfo
        {
            [FieldOffset(0)] public uint SourceAdapterLow;
            [FieldOffset(4)] public int SourceAdapterHigh;
            [FieldOffset(8)] public uint SourceId;
        }

        [StructLayout(LayoutKind.Explicit, Size = 64)]
        private struct ModeInfo
        {
            [FieldOffset(0)] public uint InfoType;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
        }

        private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdc, ref RECT rc, IntPtr data);

        [DllImport("user32.dll")]
        private static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPaths, out uint numModes);

        [DllImport("user32.dll")]
        private static extern int QueryDisplayConfig(uint flags, ref uint numPaths, [Out] PathInfo[] paths,
            ref uint numModes, [Out] ModeInfo[] modes, IntPtr currentTopologyId);

        [DllImport("user32.dll")]
        private static extern int SetDisplayConfig(uint numPaths, IntPtr paths, uint numModes, IntPtr modes, uint flags);

        [DllImport("user32.dll")]
        private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc proc, IntPtr data);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);

        public static IReadOnlyList<MonitorBounds> GetMonitors()
        {
            var list = new List<MonitorBounds>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr _, ref RECT _, IntPtr _) =>
            {
                var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                if (GetMonitorInfo(h, ref mi))
                {
                    var r = mi.rcMonitor;
                    list.Add(new MonitorBounds(h, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top,
                        (mi.dwFlags & MONITORINFOF_PRIMARY) != 0));
                }
                return true;
            }, IntPtr.Zero);
            return list;
        }

        public static IntPtr MonitorOf(IntPtr hwnd) => MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MONITORINFOEX
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DEVMODE
        {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
            public ushort dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
            public uint dmFields;
            public int dmPositionX, dmPositionY;
            public uint dmDisplayOrientation, dmDisplayFixedOutput;
            public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
            public ushort dmLogPixels;
            public uint dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
            public uint dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
        }

        private const int ENUM_CURRENT_SETTINGS = -1;

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetMonitorInfoW")]
        private static extern bool GetMonitorInfoEx(IntPtr hMonitor, ref MONITORINFOEX info);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE mode);

        /// <summary>Độ phân giải & tần số quét hiện tại của một màn hình; null nếu Windows không trả lời.</summary>
        public static (int Width, int Height, int Hz)? GetDisplayMode(IntPtr hMonitor)
        {
            string? dev = DeviceName(hMonitor);
            if (dev == null) return null;
            var dm = new DEVMODE { dmSize = (ushort)Marshal.SizeOf<DEVMODE>() };
            if (!EnumDisplaySettings(dev, ENUM_CURRENT_SETTINGS, ref dm)) return null;
            return ((int)dm.dmPelsWidth, (int)dm.dmPelsHeight, (int)dm.dmDisplayFrequency);
        }

        private static string? DeviceName(IntPtr hMonitor)
        {
            var mi = new MONITORINFOEX { cbSize = Marshal.SizeOf<MONITORINFOEX>() };
            return GetMonitorInfoEx(hMonitor, ref mi) && !string.IsNullOrEmpty(mi.szDevice) ? mi.szDevice : null;
        }

        private const int MaxModesScanned = 4096;
        private const int DM_PELSWIDTH = 0x80000, DM_PELSHEIGHT = 0x100000, DM_DISPLAYFREQUENCY = 0x400000;
        private const uint CDS_FULLSCREEN = 0x4; // chế độ TẠM: Windows tự trả lại khi MinNote thoát (kể cả khi bị tắt đột ngột)
        private const int DISP_CHANGE_SUCCESSFUL = 0;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int ChangeDisplaySettingsEx(string deviceName, ref DEVMODE mode, IntPtr hwnd, uint flags, IntPtr param);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "ChangeDisplaySettingsExW")]
        private static extern int ChangeDisplaySettingsExReset(string deviceName, IntPtr mode, IntPtr hwnd, uint flags, IntPtr param);

        /// <summary>Mọi chế độ (rộng, cao, Hz) màn hình hỗ trợ.</summary>
        public static IReadOnlyList<(int Width, int Height, int Hz)> ListModes(IntPtr hMonitor)
        {
            var list = new List<(int, int, int)>();
            string? dev = DeviceName(hMonitor);
            if (dev == null) return list;
            var dm = new DEVMODE { dmSize = (ushort)Marshal.SizeOf<DEVMODE>() };
            for (int i = 0; i < MaxModesScanned && EnumDisplaySettings(dev, i, ref dm); i++)
                list.Add(((int)dm.dmPelsWidth, (int)dm.dmPelsHeight, (int)dm.dmDisplayFrequency));
            return list;
        }

        /// <summary>
        /// Thuần logic: chọn chế độ chiếu mượt (≥ minHz) cùng tỉ lệ khung với chế độ hiện tại, ưu tiên 1920×1080,
        /// rồi độ phân giải lớn nhất; null nếu hiện tại đã đủ mượt hoặc không có chế độ phù hợp.
        /// </summary>
        public static (int Width, int Height, int Hz)? PickSmoothMode(
            (int Width, int Height, int Hz) current, IEnumerable<(int Width, int Height, int Hz)> modes, int minHz = 50)
        {
            if (current.Hz >= minHz || current.Width <= 0 || current.Height <= 0) return null;
            double aspect = (double)current.Width / current.Height;
            return modes
                .Where(m => m.Hz >= minHz && m.Hz <= 144 && m.Width >= 1280 && m.Height > 0
                            && Math.Abs((double)m.Width / m.Height - aspect) < 0.02)
                .OrderByDescending(m => m.Width == 1920 && m.Height == 1080)
                .ThenByDescending(m => (long)m.Width * m.Height)
                .ThenBy(m => Math.Abs(m.Hz - 60))
                .Cast<(int Width, int Height, int Hz)?>()
                .FirstOrDefault();
        }

        /// <summary>Tạm đổi chế độ hình của màn hình (không ghi vào cài đặt Windows). Trả về true nếu thành công.</summary>
        public static bool ApplyTemporaryMode(IntPtr hMonitor, (int Width, int Height, int Hz) mode, out string? device)
        {
            device = DeviceName(hMonitor);
            if (device == null) return false;
            var dm = new DEVMODE
            {
                dmSize = (ushort)Marshal.SizeOf<DEVMODE>(),
                dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY,
                dmPelsWidth = (uint)mode.Width,
                dmPelsHeight = (uint)mode.Height,
                dmDisplayFrequency = (uint)mode.Hz
            };
            return ChangeDisplaySettingsEx(device, ref dm, IntPtr.Zero, CDS_FULLSCREEN, IntPtr.Zero) == DISP_CHANGE_SUCCESSFUL;
        }

        /// <summary>Trả màn hình về đúng chế độ đã lưu trong cài đặt Windows.</summary>
        public static bool RestoreMode(string device) =>
            ChangeDisplaySettingsExReset(device, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero) == DISP_CHANGE_SUCCESSFUL;

        /// <summary>
        /// Chọn màn hình chiếu: màn hình lớn nhất KHÁC màn hình đang chứa cửa sổ chính (ưu tiên màn hình không phải chính).
        /// Trả về null khi chỉ có một màn hình (hoặc đang ở chế độ Nhân bản — Windows gộp thành một màn hình).
        /// </summary>
        public static MonitorBounds? PickProjectorMonitor(IReadOnlyList<MonitorBounds> monitors, IntPtr mainMonitor) =>
            monitors
                .Where(m => m.Handle != mainMonitor && m.Width > 0 && m.Height > 0)
                .OrderBy(m => m.IsPrimary)
                .ThenByDescending(m => m.Area)
                .FirstOrDefault();

        /// <summary>
        /// True khi có ≥ 2 đầu ra đang hoạt động nhưng dùng chung một nguồn hình (Win+P → Nhân bản).
        /// </summary>
        public static bool IsDuplicateMode()
        {
            try
            {
                if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out uint np, out uint nm) != ERROR_SUCCESS || np < 2)
                    return false;
                var paths = new PathInfo[np];
                var modes = new ModeInfo[nm];
                if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref np, paths, ref nm, modes, IntPtr.Zero) != ERROR_SUCCESS)
                    return false;
                return HasSharedSource(paths.Take((int)np).Select(p => (p.SourceAdapterLow, p.SourceAdapterHigh, p.SourceId)));
            }
            catch (Exception)
            {
                return false;
            }
        }

        /// <summary>Thuần logic (tách riêng để kiểm thử): nhiều đường hình dùng chung một nguồn ⇒ Nhân bản.</summary>
        public static bool HasSharedSource(IEnumerable<(uint AdapterLow, int AdapterHigh, uint SourceId)> sources)
        {
            var all = sources.ToList();
            return all.Count >= 2 && all.Distinct().Count() < all.Count;
        }

        /// <summary>Chuyển Windows sang chế độ Mở rộng (tương đương Win+P → Mở rộng). Trả về mã lỗi Win32 (0 = thành công).</summary>
        public static int SwitchToExtend() =>
            SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, SDC_APPLY | SDC_TOPOLOGY_EXTEND);
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
