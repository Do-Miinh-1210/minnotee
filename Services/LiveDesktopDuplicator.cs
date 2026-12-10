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
using System.Runtime.InteropServices;

namespace MinNote.Services
{
    /// <summary>
    /// Chụp màn hình bằng Desktop Duplication (DXGI): GPU chép sẵn ảnh màn hình, chỉ báo khi màn hình đổi
    /// ⇒ ~1–3 ms mỗi khung thay vì BitBlt 22–42 ms, và biết "không đổi" để khỏi chép lại.
    /// Gọi toàn bộ trên một luồng (luồng chụp). Không có hình (máy ảo, màn hình khoá, xoay màn hình…) ⇒ trả NotReady để dùng BitBlt.
    /// </summary>
    public sealed unsafe class LiveDesktopDuplicator : IDisposable
    {
        public enum Result { Ok, Unchanged, NotReady, Lost }

        private const int WaitTimeout = unchecked((int)0x887A0027);
        private const uint FormatBgra = 87, UsageStaging = 3, CpuRead = 0x20000, MapRead = 1, BgraSupport = 0x20, SdkVersion = 7;
        private const long RetryMs = 3000;
        private static readonly Guid IidFactory1 = new("770aae78-f26f-4dba-a829-253c83d1b387");
        private static readonly Guid IidOutput1 = new("00cddea8-939b-4b83-a340-a685226666cc");
        private static readonly Guid IidTexture2D = new("6f15aaf2-d208-4e89-9ab4-489535d34f9c");

        private readonly Action<string> _log;
        private IntPtr _device, _context, _dup, _copy, _staging;
        private int _ox, _oy, _ow, _oh; // vùng màn hình đang nhân bản (toạ độ desktop, điểm ảnh thật)
        private int _stW, _stH;
        private bool _haveFrame;
        private long _retryAt;
        private bool _loggedFail;

        public LiveDesktopDuplicator(Action<string> log) => _log = log;

        /// <summary>
        /// Chép vùng (x, y, w, h) vào dest (BGRA top-down, bước w*4) khi màn hình có khung mới hoặc force.
        /// Unchanged ⇒ dest giữ nguyên (khung trước vẫn đúng).
        /// </summary>
        public Result Capture(int x, int y, int w, int h, IntPtr dest, bool force)
        {
            if (w < 2 || h < 2 || dest == IntPtr.Zero) return Result.NotReady;
            if (_dup == IntPtr.Zero || x < _ox || y < _oy || x + w > _ox + _ow || y + h > _oy + _oh)
            {
                Release();
                if (Environment.TickCount64 < _retryAt || !Open(x, y, w, h)) return Result.NotReady;
            }

            var info = stackalloc byte[48]; // DXGI_OUTDUPL_FRAME_INFO
            IntPtr res = IntPtr.Zero;
            int hr = ((delegate* unmanaged[Stdcall]<IntPtr, uint, byte*, IntPtr*, int>)Fn(_dup, 8))(_dup, _haveFrame ? 0u : 100u, info, &res);
            if (hr == WaitTimeout)
            {
                if (!_haveFrame) return Result.NotReady;
            }
            else if (hr < 0)
            {
                _log($"[LiveCapture] Desktop Duplication mất quyền (0x{hr:X8}), tạo lại sau 1 giây");
                Release();
                _retryAt = Environment.TickCount64 + 1000;
                return Result.Lost;
            }
            else
            {
                bool newImage = *(long*)info != 0 || !_haveFrame; // chỉ chuột nhúc nhích ⇒ ảnh màn hình không đổi
                bool copied;
                try
                {
                    copied = !newImage || CopyFrame(res);
                }
                finally
                {
                    if (res != IntPtr.Zero) Marshal.Release(res);
                    ((delegate* unmanaged[Stdcall]<IntPtr, int>)Fn(_dup, 14))(_dup); // ReleaseFrame
                }
                if (!copied)
                {
                    Release();
                    _retryAt = Environment.TickCount64 + RetryMs;
                    return Result.Lost;
                }
                if (newImage)
                {
                    _haveFrame = true;
                    _loggedFail = false; // chạy được rồi ⇒ lần hỏng sau lại được ghi nhật ký
                    force = true;
                }
            }
            if (!force) return Result.Unchanged;
            return CopyRegion(x - _ox, y - _oy, w, h, dest) ? Result.Ok : Result.Lost;
        }

        public void Dispose() => Release();

        private bool CopyFrame(IntPtr res)
        {
            Guid iid = IidTexture2D;
            if (res == IntPtr.Zero || Marshal.QueryInterface(res, in iid, out IntPtr tex) < 0) return Fail("khung không phải texture");
            try
            {
                if (!_haveFrame)
                {
                    // CopyResource lặng lẽ bỏ qua khi khác cỡ / định dạng ⇒ kiểm một lần, sai thì để GDI chụp (khỏi phát khung đen)
                    var d = stackalloc uint[11];
                    ((delegate* unmanaged[Stdcall]<IntPtr, uint*, void>)Fn(tex, 10))(tex, d); // ID3D11Texture2D::GetDesc
                    if (d[0] != (uint)_ow || d[1] != (uint)_oh || d[4] != FormatBgra) return Fail($"ảnh màn hình {d[0]}x{d[1]} định dạng {d[4]}");
                }
                ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr, IntPtr, void>)Fn(_context, 47))(_context, _copy, tex); // CopyResource
            }
            finally { Marshal.Release(tex); }
            return true;
        }

        private bool CopyRegion(int rx, int ry, int w, int h, IntPtr dest)
        {
            if (_stW != w || _stH != h)
            {
                if (_staging != IntPtr.Zero) Marshal.Release(_staging);
                _staging = CreateTexture((uint)w, (uint)h, UsageStaging, CpuRead);
                (_stW, _stH) = _staging == IntPtr.Zero ? (0, 0) : (w, h);
                if (_staging == IntPtr.Zero) return false;
            }
            var box = stackalloc uint[6] { (uint)rx, (uint)ry, 0, (uint)(rx + w), (uint)(ry + h), 1 };
            ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, uint, uint, uint, IntPtr, uint, uint*, void>)Fn(_context, 46))(
                _context, _staging, 0, 0, 0, 0, _copy, 0, box); // CopySubresourceRegion
            var mapped = stackalloc byte[16]; // D3D11_MAPPED_SUBRESOURCE { void* pData; UINT RowPitch; UINT DepthPitch; }
            int hr = ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, uint, uint, byte*, int>)Fn(_context, 14))(_context, _staging, 0, MapRead, 0, mapped);
            if (hr < 0) return false;
            try
            {
                byte* src = *(byte**)mapped;
                int pitch = *(int*)(mapped + 8), row = w * 4;
                byte* dst = (byte*)dest;
                for (int y = 0; y < h; y++) Buffer.MemoryCopy(src + (long)y * pitch, dst + (long)y * row, row, row);
            }
            finally { ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, void>)Fn(_context, 15))(_context, _staging, 0); } // Unmap
            return true;
        }

        // Tìm màn hình chứa trọn vùng cần chụp, tạo thiết bị D3D trên đúng card đồ hoạ điều khiển màn hình đó
        private bool Open(int x, int y, int w, int h)
        {
            _retryAt = Environment.TickCount64 + RetryMs;
            IntPtr factory = IntPtr.Zero;
            try
            {
                Guid iidF = IidFactory1;
                if (CreateDXGIFactory1(in iidF, out factory) < 0) return Fail("CreateDXGIFactory1");
                for (uint a = 0; ; a++)
                {
                    IntPtr adapter;
                    if (((delegate* unmanaged[Stdcall]<IntPtr, uint, IntPtr*, int>)Fn(factory, 12))(factory, a, &adapter) < 0) break; // EnumAdapters1
                    try
                    {
                        for (uint o = 0; ; o++)
                        {
                            IntPtr output;
                            if (((delegate* unmanaged[Stdcall]<IntPtr, uint, IntPtr*, int>)Fn(adapter, 7))(adapter, o, &output) < 0) break; // EnumOutputs
                            try
                            {
                                if (TryOutput(adapter, output, x, y, w, h)) return true;
                            }
                            finally { Marshal.Release(output); }
                        }
                    }
                    finally { Marshal.Release(adapter); }
                }
                return Fail("không có màn hình chứa trọn vùng viết");
            }
            finally
            {
                if (factory != IntPtr.Zero) Marshal.Release(factory);
            }
        }

        private bool TryOutput(IntPtr adapter, IntPtr output, int x, int y, int w, int h)
        {
            var desc = stackalloc byte[96]; // DXGI_OUTPUT_DESC
            if (((delegate* unmanaged[Stdcall]<IntPtr, byte*, int>)Fn(output, 7))(output, desc) < 0) return false;
            int l = *(int*)(desc + 64), t = *(int*)(desc + 68), r = *(int*)(desc + 72), b = *(int*)(desc + 76);
            int attached = *(int*)(desc + 80), rotation = *(int*)(desc + 84);
            if (attached == 0 || x < l || y < t || x + w > r || y + h > b) return false;
            if (rotation > 1) return Fail("màn hình đang xoay");

            Guid iidO1 = IidOutput1;
            if (Marshal.QueryInterface(output, in iidO1, out IntPtr output1) < 0) return Fail("IDXGIOutput1");
            try
            {
                int hr = D3D11CreateDevice(adapter, 0, IntPtr.Zero, BgraSupport, IntPtr.Zero, 0, SdkVersion, out _device, out _, out _context);
                if (hr < 0) return Fail($"D3D11CreateDevice 0x{hr:X8}");
                IntPtr dup;
                hr = ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr, IntPtr*, int>)Fn(output1, 22))(output1, _device, &dup); // DuplicateOutput
                if (hr < 0)
                {
                    Release();
                    return Fail($"DuplicateOutput 0x{hr:X8}");
                }
                _dup = dup;
                (_ox, _oy, _ow, _oh) = (l, t, r - l, b - t);
                _copy = CreateTexture((uint)_ow, (uint)_oh, 0, 0);
                if (_copy == IntPtr.Zero)
                {
                    Release();
                    return Fail("không tạo được bộ đệm GPU");
                }
                _haveFrame = false;
                _log($"[LiveCapture] Desktop Duplication sẵn sàng (màn hình {_ow}x{_oh} tại {_ox},{_oy})");
                return true;
            }
            finally { Marshal.Release(output1); }
        }

        private IntPtr CreateTexture(uint w, uint h, uint usage, uint cpu)
        {
            var d = stackalloc uint[11] { w, h, 1, 1, FormatBgra, 1, 0, usage, 0, cpu, 0 }; // D3D11_TEXTURE2D_DESC
            IntPtr tex;
            int hr = ((delegate* unmanaged[Stdcall]<IntPtr, uint*, IntPtr, IntPtr*, int>)Fn(_device, 5))(_device, d, IntPtr.Zero, &tex); // CreateTexture2D
            return hr < 0 ? IntPtr.Zero : tex;
        }

        private bool Fail(string why)
        {
            if (!_loggedFail) _log($"[LiveCapture] Chưa dùng được Desktop Duplication ({why}) ⇒ chụp bằng GDI, thử lại sau");
            _loggedFail = true;
            return false;
        }

        private void Release()
        {
            Rel(ref _staging);
            Rel(ref _copy);
            Rel(ref _dup);
            Rel(ref _context);
            Rel(ref _device);
            (_stW, _stH, _ow, _oh) = (0, 0, 0, 0);
            _haveFrame = false;
        }

        private static void Rel(ref IntPtr p)
        {
            if (p != IntPtr.Zero) Marshal.Release(p);
            p = IntPtr.Zero;
        }

        private static void* Fn(IntPtr obj, int slot) => (*(void***)obj)[slot];

        [DllImport("dxgi.dll")] private static extern int CreateDXGIFactory1(in Guid riid, out IntPtr factory);

        [DllImport("d3d11.dll")]
        private static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software, uint flags, IntPtr levels, uint numLevels,
            uint sdkVersion, out IntPtr device, out int level, out IntPtr context);
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
