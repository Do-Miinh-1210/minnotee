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
using System.Threading;

namespace MinNote.Services
{
    /// <summary>
    /// Webcam qua Media Foundation SourceReader (tự giải MJPG / NV12 → RGB32) trên luồng riêng; giữ khung mới nhất trong bộ nhớ.
    /// Chỉ mở khi bố cục cảnh cần webcam; không ghi hình ra đâu cả.
    /// </summary>
    public sealed class LiveWebcam : IDisposable
    {
        private const uint MfVersion = 0x00020070;
        private const uint FirstVideoStream = 0xFFFFFFFC;
        private const uint ReaderError = 0x1, ReaderEnd = 0x2;
        private const int StartTimeoutMs = 6000;
        private static readonly Guid SourceType = new("c60ac5fe-252a-478f-a0ef-bc8fa5f7cad3");
        private static readonly Guid SourceTypeVidcap = new("8ac3587a-4ae7-42d8-99e0-0a6013eef90f");
        private static readonly Guid FriendlyName = new("60d0e559-52f8-4fa2-bbce-acdb34a8ec01");
        private static readonly Guid EnableVideoProcessing = new("fb394f3d-ccf1-42ee-bbb3-f9b845d5681d");
        private static readonly Guid MtMajorType = new("48eba18e-f8c9-4687-bf11-0a74c9f96a8f");
        private static readonly Guid MtSubtype = new("f7e34c9a-42e8-4714-b74b-cb29d72c35e5");
        private static readonly Guid MtFrameSize = new("1652c33d-d6b2-4012-b834-72030849a37d");
        private static readonly Guid MtFrameRate = new("c459a2e8-3d2c-4e44-b132-fee5156c7bb0");
        private static readonly Guid MtDefaultStride = new("644b4e48-1e02-4516-b0eb-c01ca9d49ac6");
        private static readonly Guid MediaTypeVideo = new("73646976-0000-0010-8000-00AA00389B71");
        private static readonly Guid VideoFormatRgb32 = new("00000016-0000-0010-8000-00AA00389B71");
        private static readonly Guid IidMediaSource = new("279a808d-aec7-40c8-9c6b-a6b492c78a66");

        private readonly Action<string> _log;
        private readonly object _gate = new();
        private readonly ManualResetEventSlim _ready = new(false);
        private Thread? _thread;
        private volatile bool _stop;
        private bool _ok;
        private byte[] _front = Array.Empty<byte>(), _back = Array.Empty<byte>();
        private int _w, _h;
        private long _seq;

        public string Name { get; }

        private LiveWebcam(string name, Action<string> log) => (Name, _log) = (name, log);

        /// <summary>Tên các webcam đang cắm (gọi ở luồng nền: liệt kê mất vài trăm ms).</summary>
        public static IReadOnlyList<string> ListDevices()
        {
            var names = new List<string>();
            if (MFStartup(MfVersion, 0) < 0) return names;
            try
            {
                foreach (var act in Enumerate())
                {
                    names.Add(ReadName(act));
                    Marshal.ReleaseComObject(act);
                }
            }
            catch (COMException) { }
            finally { MFShutdown(); }
            return names;
        }

        /// <summary>Mở webcam theo tên ("" ⇒ cái đầu tiên). null nếu không có / đang bị app khác giữ.</summary>
        public static LiveWebcam? Start(string name, Action<string> log)
        {
            var cam = new LiveWebcam(name, log);
            cam._thread = new Thread(cam.Run) { IsBackground = true, Name = "MinNote-LiveWebcam" };
            cam._thread.SetApartmentState(ApartmentState.MTA);
            cam._thread.Start();
            if (cam._ready.Wait(StartTimeoutMs) && cam._ok) return cam;
            cam.Dispose();
            return null;
        }

        /// <summary>Chép khung mới nhất (BGRA top-down) nếu mới hơn seq. Gọi được từ nhiều luồng, mỗi bên giữ seq riêng.</summary>
        public bool TryCopyLatest(ref byte[] buf, out int w, out int h, ref long seq)
        {
            lock (_gate)
            {
                (w, h) = (_w, _h);
                if (_seq == seq || _w == 0) return false;
                int bytes = _w * _h * 4;
                if (buf.Length < bytes) buf = new byte[bytes];
                Buffer.BlockCopy(_front, 0, buf, 0, bytes);
                seq = _seq;
                return true;
            }
        }

        /// <summary>Thuần logic: chọn định dạng gần 720p nhất (cao hơn được, thấp hơn bị phạt gấp đôi), ưu tiên ≥ 24 hình/giây.</summary>
        public static int PickBest(IReadOnlyList<(int W, int H, double Fps)> types)
        {
            if (types.Count == 0) return -1;
            bool anyFast = types.Any(t => t.Fps >= 24);
            int best = -1;
            (int Dist, double Fps) bestKey = (int.MaxValue, 0);
            for (int i = 0; i < types.Count; i++)
            {
                var (w, h, fps) = types[i];
                if ((anyFast && fps < 24) || w <= 0 || h <= 0 || w > 1920 || h > 1080) continue;
                int dist = h >= 720 ? h - 720 : (720 - h) * 2;
                if (dist < bestKey.Dist || (dist == bestKey.Dist && fps > bestKey.Fps)) (best, bestKey) = (i, (dist, fps));
            }
            return best;
        }

        public void Dispose()
        {
            _stop = true;
            if (_thread != null && Thread.CurrentThread != _thread) _thread.Join(1500);
        }

        private void Run()
        {
            if (MFStartup(MfVersion, 0) < 0)
            {
                _ready.Set();
                return;
            }
            ICamActivate? act = null;
            ICamSourceReader? reader = null;
            try
            {
                var all = Enumerate();
                act = all.FirstOrDefault(a => Name.Length == 0 || ReadName(a) == Name) ?? all.FirstOrDefault();
                foreach (var a in all.Where(a => !ReferenceEquals(a, act))) Marshal.ReleaseComObject(a);
                if (act == null)
                {
                    _log("[LiveWebcam] Không thấy webcam nào");
                    return;
                }
                Mf.Check(act.ActivateObject(IidMediaSource, out object source), "webcam ActivateObject");
                Mf.Check(MFCreateAttributes(out ICamAttributes ra, 1), "MFCreateAttributes");
                ra.SetUINT32(EnableVideoProcessing, 1);
                try { Mf.Check(MFCreateSourceReaderFromMediaSource(source, ra, out reader), "MFCreateSourceReaderFromMediaSource"); }
                finally
                {
                    Marshal.ReleaseComObject(ra);
                    Marshal.ReleaseComObject(source); // reader giữ tham chiếu riêng; ShutdownObject ở cuối tắt nguồn
                }
                Configure(reader);
                _ok = true;
                _ready.Set();
                Pump(reader);
            }
            catch (Exception ex) when (ex is COMException or InvalidCastException or ArgumentException)
            {
                _log($"[LiveWebcam] Không mở được webcam \"{Name}\": {ex.Message} (có thể app khác như Zoom / Meet đang dùng)");
            }
            finally
            {
                if (reader != null) Marshal.ReleaseComObject(reader);
                if (act != null)
                {
                    try { act.ShutdownObject(); } catch (COMException) { }
                    Marshal.ReleaseComObject(act);
                }
                MFShutdown();
                _ready.Set();
            }
        }

        // Chọn định dạng gốc gần 720p rồi xin RGB32 (SourceReader tự chèn bộ giải mã + đổi màu)
        private void Configure(ICamSourceReader reader)
        {
            var natives = new List<ICamMediaType>();
            var info = new List<(int W, int H, double Fps)>();
            for (uint i = 0; reader.GetNativeMediaType(FirstVideoStream, i, out ICamMediaType t) >= 0; i++)
            {
                t.GetUINT64(MtFrameSize, out ulong fs);
                t.GetUINT64(MtFrameRate, out ulong fr);
                uint num = (uint)(fr >> 32), den = (uint)fr;
                natives.Add(t);
                info.Add(((int)(fs >> 32), (int)(uint)fs, den == 0 ? 0 : (double)num / den));
            }
            int best = PickBest(info);
            if (best >= 0 && reader.SetCurrentMediaType(FirstVideoStream, IntPtr.Zero, natives[best]) < 0)
                _log("[LiveWebcam] Không chọn được định dạng gốc, dùng mặc định của webcam");
            natives.ForEach(t => Marshal.ReleaseComObject(t));

            Mf.Check(MFCreateMediaType(out ICamMediaType rgb), "MFCreateMediaType");
            rgb.SetGUID(MtMajorType, MediaTypeVideo);
            rgb.SetGUID(MtSubtype, VideoFormatRgb32);
            Mf.Check(reader.SetCurrentMediaType(FirstVideoStream, IntPtr.Zero, rgb), "webcam → RGB32");
            Marshal.ReleaseComObject(rgb);
            Mf.Check(reader.GetCurrentMediaType(FirstVideoStream, out ICamMediaType cur), "GetCurrentMediaType");
            cur.GetUINT64(MtFrameSize, out ulong size);
            (_w, _h) = ((int)(size >> 32), (int)(uint)size);
            Marshal.ReleaseComObject(cur);
            if (_w < 2 || _h < 2 || _w > 4096 || _h > 4096) throw new ArgumentException($"Cỡ khung webcam lạ {_w}x{_h}");
            _w = 0; // chưa có khung ⇒ người đọc thấy rỗng
            _log($"[LiveWebcam] Đã mở \"{Name}\" {(int)(size >> 32)}x{(int)(uint)size}");
        }

        private void Pump(ICamSourceReader reader)
        {
            while (!_stop)
            {
                int hr = reader.ReadSample(FirstVideoStream, 0, out _, out uint flags, out _, out ICamSample? sample);
                if (hr < 0 || (flags & (ReaderError | ReaderEnd)) != 0)
                {
                    _log($"[LiveWebcam] Webcam ngừng gửi hình (0x{hr:X8}, cờ {flags})");
                    return;
                }
                if (sample == null) continue;
                try { Copy(reader, sample); }
                finally { Marshal.ReleaseComObject(sample); }
            }
        }

        private void Copy(ICamSourceReader reader, ICamSample sample)
        {
            if (sample.ConvertToContiguousBuffer(out IMFMediaBuffer buf) < 0) return;
            try
            {
                reader.GetCurrentMediaType(FirstVideoStream, out ICamMediaType cur);
                cur.GetUINT64(MtFrameSize, out ulong size);
                int stride = cur.GetUINT32(MtDefaultStride, out uint st) >= 0 ? (int)st : 0;
                Marshal.ReleaseComObject(cur);
                int w = (int)(size >> 32), h = (int)(uint)size, row = w * 4;
                if (w < 2 || h < 2 || w > 4096 || h > 4096) return;
                if (stride == 0) stride = row;
                if (_back.Length < row * h) _back = new byte[row * h];
                // Ưu tiên IMF2DBuffer: trả thẳng hàng trên cùng + bước (âm nếu ảnh lưu từ dưới lên) ⇒ không bao giờ lộn ngược
                if (buf is ICam2DBuffer b2 && b2.Lock2D(out IntPtr line0, out int pitch) >= 0)
                {
                    try
                    {
                        if (Math.Abs(pitch) < row) return;
                        for (int y = 0; y < h; y++) Marshal.Copy(line0 + y * pitch, _back, y * row, row);
                    }
                    finally { b2.Unlock2D(); }
                }
                else
                {
                    if (buf.Lock(out IntPtr p, out _, out int len) < 0) return;
                    try
                    {
                        if (len < Math.Abs(stride) * (h - 1) + row) return;
                        IntPtr top = stride < 0 ? p + (-stride) * (h - 1) : p; // RGB32 có thể lưu từ dưới lên (bước âm)
                        for (int y = 0; y < h; y++) Marshal.Copy(top + y * stride, _back, y * row, row);
                    }
                    finally { buf.Unlock(); }
                }
                lock (_gate)
                {
                    (_front, _back) = (_back, _front);
                    (_w, _h) = (w, h);
                    _seq++;
                }
            }
            finally { Marshal.ReleaseComObject(buf); }
        }

        private static List<ICamActivate> Enumerate()
        {
            var list = new List<ICamActivate>();
            Mf.Check(MFCreateAttributes(out ICamAttributes attrs, 1), "MFCreateAttributes");
            try
            {
                attrs.SetGUID(SourceType, SourceTypeVidcap);
                Mf.Check(MFEnumDeviceSources(attrs, out IntPtr arr, out uint count), "MFEnumDeviceSources");
                for (int i = 0; i < count; i++)
                {
                    IntPtr p = Marshal.ReadIntPtr(arr, i * IntPtr.Size);
                    list.Add((ICamActivate)Marshal.GetObjectForIUnknown(p));
                    Marshal.Release(p);
                }
                CoTaskMemFree(arr);
            }
            finally { Marshal.ReleaseComObject(attrs); }
            return list;
        }

        private static string ReadName(ICamActivate act)
        {
            if (act.GetAllocatedString(FriendlyName, out IntPtr s, out _) < 0 || s == IntPtr.Zero) return "Webcam";
            try { return Marshal.PtrToStringUni(s) ?? "Webcam"; }
            finally { CoTaskMemFree(s); }
        }

        [DllImport("mfplat.dll")] private static extern int MFStartup(uint version, uint flags);
        [DllImport("mfplat.dll")] private static extern int MFShutdown();
        [DllImport("mfplat.dll")] private static extern int MFCreateAttributes(out ICamAttributes attrs, uint size);
        [DllImport("mfplat.dll")] private static extern int MFCreateMediaType(out ICamMediaType type);
        [DllImport("mf.dll")] private static extern int MFEnumDeviceSources(ICamAttributes attrs, out IntPtr activates, out uint count);
        [DllImport("mfreadwrite.dll")] private static extern int MFCreateSourceReaderFromMediaSource([MarshalAs(UnmanagedType.IUnknown)] object source, ICamAttributes attrs, out ICamSourceReader reader);
        [DllImport("ole32.dll")] private static extern void CoTaskMemFree(IntPtr p);
    }

    // Chỉ khai báo các ô vtable cần gọi (ô _N giữ chỗ cho đúng thứ tự IMFAttributes, không bao giờ gọi). Thứ tự theo mfobjects.h / mfreadwrite.h.
    [ComImport, Guid("2cd2d921-c447-44a7-a13c-4adabfc247e3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICamAttributes
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9();
        void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17();
        [PreserveSig] int SetUINT32(in Guid key, uint value);      // 18
        void _19(); void _20();
        [PreserveSig] int SetGUID(in Guid key, in Guid value);     // 21
    }

    [ComImport, Guid("44ae0fa8-ea31-4109-8d2e-4cae4997c555"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICamMediaType
    {
        void _0(); void _1(); void _2(); void _3();
        [PreserveSig] int GetUINT32(in Guid key, out uint value);  // 4
        [PreserveSig] int GetUINT64(in Guid key, out ulong value); // 5
        void _6(); void _7(); void _8(); void _9(); void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18(); void _19(); void _20();
        [PreserveSig] int SetGUID(in Guid key, in Guid value);     // 21
    }

    [ComImport, Guid("7FEE9E9A-4A89-47a6-899C-B6A53A70FB67"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICamActivate
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9();
        [PreserveSig] int GetAllocatedString(in Guid key, out IntPtr value, out uint length); // 10
        void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18(); void _19();
        void _20(); void _21(); void _22(); void _23(); void _24(); void _25(); void _26(); void _27(); void _28(); void _29();
        [PreserveSig] int ActivateObject(in Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object obj); // 30
        [PreserveSig] int ShutdownObject();                                                                // 31
    }

    [ComImport, Guid("70ae66f2-c809-4e4f-8915-bdcb406b7993"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICamSourceReader
    {
        void _0(); void _1();
        [PreserveSig] int GetNativeMediaType(uint stream, uint index, out ICamMediaType type);   // 2
        [PreserveSig] int GetCurrentMediaType(uint stream, out ICamMediaType type);             // 3
        [PreserveSig] int SetCurrentMediaType(uint stream, IntPtr reserved, ICamMediaType type); // 4
        void _5();
        [PreserveSig] int ReadSample(uint stream, uint control, out uint actualStream, out uint flags, out long timestamp, out ICamSample? sample); // 6
    }

    [ComImport, Guid("7DC9D5F9-9ED9-44ec-9BBF-0600BB589FBB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICam2DBuffer
    {
        [PreserveSig] int Lock2D(out IntPtr scanline0, out int pitch); // 0
        [PreserveSig] int Unlock2D();                                 // 1
    }

    [ComImport, Guid("c40a00f2-b93a-4d80-ae8c-5a1c634f58e4"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICamSample
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9();
        void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18(); void _19();
        void _20(); void _21(); void _22(); void _23(); void _24(); void _25(); void _26(); void _27(); void _28(); void _29();
        void _30(); void _31(); void _32(); void _33(); void _34(); void _35(); void _36(); void _37();
        [PreserveSig] int ConvertToContiguousBuffer(out IMFMediaBuffer buffer); // 38
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
