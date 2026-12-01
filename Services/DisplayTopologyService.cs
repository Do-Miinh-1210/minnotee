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
            var mi = new MONITORINFOEX { cbSize = Marshal.SizeOf<MONITORINFOEX>() };
            if (!GetMonitorInfoEx(hMonitor, ref mi) || string.IsNullOrEmpty(mi.szDevice)) return null;
            var dm = new DEVMODE { dmSize = (ushort)Marshal.SizeOf<DEVMODE>() };
            if (!EnumDisplaySettings(mi.szDevice, ENUM_CURRENT_SETTINGS, ref dm)) return null;
            return ((int)dm.dmPelsWidth, (int)dm.dmPelsHeight, (int)dm.dmDisplayFrequency);
        }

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
