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
using System.Runtime.InteropServices;

namespace MinNote.Services
{
    /// <summary>
    /// Bộ mã hoá có sẵn trong Windows (Media Foundation) cho phát trực tiếp: H.264 phần mềm của Microsoft + AAC.
    /// Gọi thẳng IMFTransform (đồng bộ) để lấy khung nén thô — SinkWriter chỉ ghi được ra tệp.
    /// → skipped: bộ mã hoá phần cứng (MFT bất đồng bộ), add when CPU yếu không kịp 720p30.
    /// </summary>
    internal static class Mf
    {
        public const uint Version = 0x00020070;
        public const int ENeedMoreInput = unchecked((int)0xC00D6D72);
        public const int EStreamChange = unchecked((int)0xC00D6D61);
        public const int ENotAccepting = unchecked((int)0xC00D36B5);
        public const uint MsgBeginStreaming = 0x10000000, MsgStartOfStream = 0x10000003, MsgEndOfStream = 0x10000002;
        public const uint ProvidesSamples = 0x100, CanProvideSamples = 0x200;

        public static readonly Guid MediaTypeVideo = new("73646976-0000-0010-8000-00AA00389B71");
        public static readonly Guid MediaTypeAudio = new("73647561-0000-0010-8000-00AA00389B71");
        public static readonly Guid VideoH264 = new("34363248-0000-0010-8000-00AA00389B71");
        public static readonly Guid VideoNV12 = new("3231564E-0000-0010-8000-00AA00389B71");
        public static readonly Guid AudioAac = new("00001610-0000-0010-8000-00AA00389B71");
        public static readonly Guid AudioPcm = new("00000001-0000-0010-8000-00AA00389B71");

        public static readonly Guid MajorType = new("48eba18e-f8c9-4687-bf11-0a74c9f96a8f");
        public static readonly Guid SubType = new("f7e34c9a-42e8-4714-b74b-cb29d72c35e5");
        public static readonly Guid AvgBitrate = new("20332624-fb0d-4d9e-bd0d-cbf6786c102e");
        public static readonly Guid InterlaceMode = new("e2724bb8-e676-4806-b4b2-a8d6efb44ccd");
        public static readonly Guid FrameSize = new("1652c33d-d6b2-4012-b834-72030849a37d");
        public static readonly Guid FrameRate = new("c459a2e8-3d2c-4e44-b132-fee5156c7bb0");
        public static readonly Guid PixelAspect = new("c6376a1e-8d0a-4027-be45-6d9a0ad39bb6");
        public static readonly Guid Mpeg2Profile = new("ad76a80b-2d5c-4e0b-b375-64e520137036");
        public static readonly Guid MaxKeyframeSpacing = new("c16eb52b-73a1-476f-8d62-839d6a020652");
        public static readonly Guid AudioChannels = new("37e48bf5-645e-4c5b-89de-ada9e29b696a");
        public static readonly Guid AudioRate = new("5faeeae7-0290-4c31-9e8a-c534f68d9dba");
        public static readonly Guid AudioBits = new("f2deb57f-40fa-4764-aa33-ed4f2d1ff669");
        public static readonly Guid AudioAvgBytes = new("1aab75c8-cfef-451c-ab95-ac034b8e1731");
        public static readonly Guid AudioBlockAlign = new("322de230-9eeb-43bd-ab7a-ff412251541d");
        public static readonly Guid AacPayloadType = new("bfbabe79-7434-4d1c-94f0-72a3b9e17188");
        public static readonly Guid AacProfileLevel = new("7632f0e6-9538-4d61-acda-ea29c8c14456");

        public static readonly Guid ClsidH264Encoder = new("6ca50344-051a-4ded-9779-a43305165e35");
        public static readonly Guid ClsidAacEncoder = new("93af0c51-2275-45d2-a35b-f2ba21caed00");

        // CODECAPI (codecapi.h)
        public static readonly Guid ApiRateControlMode = new("1c0608e9-370c-4710-8a58-cb6181c42423");
        public static readonly Guid ApiMeanBitRate = new("f7222374-2144-4815-b550-a37f8e12ee52");
        public static readonly Guid ApiGopSize = new("95f31b26-95a4-41aa-9303-246a7fc6eef1");
        public static readonly Guid ApiLowLatency = new("9c27891a-ed7a-40e1-88e8-b22727a024ee");
        public static readonly Guid ApiBPictureCount = new("8d390aac-dc5c-4200-b57f-814d04babab2");

        [DllImport("mfplat.dll")] public static extern int MFStartup(uint version, uint flags);
        [DllImport("mfplat.dll")] public static extern int MFShutdown();
        [DllImport("mfplat.dll")] private static extern int MFCreateMediaType(out IMFMediaType type);
        [DllImport("mfplat.dll")] private static extern int MFCreateMemoryBuffer(int maxLength, out IMFMediaBuffer buffer);
        [DllImport("mfplat.dll")] private static extern int MFCreateSample(out IMFSample sample);

        public static void Check(int hr, string what)
        {
            if (hr < 0) throw new COMException($"{what} lỗi 0x{hr:X8}", hr);
        }

        public static ulong Pack(int hi, int lo) => ((ulong)(uint)hi << 32) | (uint)lo;

        public static IMFMediaType NewType(Guid major, Guid sub)
        {
            Check(MFCreateMediaType(out IMFMediaType t), "MFCreateMediaType");
            t.SetGUID(MajorType, major);
            t.SetGUID(SubType, sub);
            return t;
        }

        public static IMFSample MakeSample(byte[] data, int length, long time, long duration)
        {
            IMFSample s = MakeEmptySample(Math.Max(1, length));
            IMFMediaBuffer? buf = null;
            try
            {
                Check(s.GetBufferByIndex(0, out buf), "GetBufferByIndex");
                Check(buf.Lock(out IntPtr p, out _, out _), "Lock");
                try { Marshal.Copy(data, 0, p, length); }
                finally { buf.Unlock(); }
                buf.SetCurrentLength(length);
                s.SetSampleTime(time);
                s.SetSampleDuration(duration);
                return s;
            }
            catch
            {
                Release(s);
                throw;
            }
            finally
            {
                Release(buf);
            }
        }

        public static IMFSample MakeEmptySample(int capacity)
        {
            Check(MFCreateMemoryBuffer(capacity, out IMFMediaBuffer buf), "MFCreateMemoryBuffer");
            try
            {
                Check(MFCreateSample(out IMFSample s), "MFCreateSample");
                int hr = s.AddBuffer(buf);
                if (hr < 0)
                {
                    Release(s);
                    Check(hr, "AddBuffer");
                }
                return s;
            }
            finally
            {
                Release(buf);
            }
        }

        public static byte[] ReadSample(IMFSample s)
        {
            Check(s.ConvertToContiguousBuffer(out IMFMediaBuffer buf), "ConvertToContiguousBuffer");
            try
            {
                Check(buf.Lock(out IntPtr p, out _, out int len), "Lock");
                try
                {
                    var b = new byte[len];
                    Marshal.Copy(p, b, 0, len);
                    return b;
                }
                finally { buf.Unlock(); }
            }
            finally
            {
                Release(buf);
            }
        }

        public static void Release(object? o)
        {
            if (o != null && Marshal.IsComObject(o)) Marshal.ReleaseComObject(o);
        }
    }

    // Chỉ khai báo các ô vtable cần gọi (ô _N giữ chỗ cho đúng thứ tự, không bao giờ gọi).
    [ComImport, Guid("44ae0fa8-ea31-4109-8d2e-4cae4997c555"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMFMediaType
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8();
        void _9(); void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17();
        [PreserveSig] int SetUINT32(in Guid key, uint value);     // 18
        [PreserveSig] int SetUINT64(in Guid key, ulong value);    // 19
        void _20();
        [PreserveSig] int SetGUID(in Guid key, in Guid value);    // 21
    }

    [ComImport, Guid("c40a00f2-b93a-4d80-ae8c-5a1c634f58e4"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMFSample
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9();
        void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18(); void _19();
        void _20(); void _21(); void _22(); void _23(); void _24(); void _25(); void _26(); void _27(); void _28(); void _29();
        void _30(); void _31();
        [PreserveSig] int GetSampleTime(out long time);                          // 32
        [PreserveSig] int SetSampleTime(long time);                              // 33
        void _34();
        [PreserveSig] int SetSampleDuration(long duration);                      // 35
        void _36();
        [PreserveSig] int GetBufferByIndex(int index, out IMFMediaBuffer buffer); // 37
        [PreserveSig] int ConvertToContiguousBuffer(out IMFMediaBuffer buffer);  // 38
        [PreserveSig] int AddBuffer(IMFMediaBuffer buffer);                      // 39
    }

    [ComImport, Guid("045FA593-8799-42b8-BC8D-8968C6453507"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMFMediaBuffer
    {
        [PreserveSig] int Lock(out IntPtr buffer, out int maxLength, out int currentLength);
        [PreserveSig] int Unlock();
        [PreserveSig] int GetCurrentLength(out int length);
        [PreserveSig] int SetCurrentLength(int length);
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct MftOutputStreamInfo
    {
        public uint Flags, Size, Alignment;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct MftOutputDataBuffer
    {
        public uint StreamId;
        public IntPtr Sample;
        public uint Status;
        public IntPtr Events;
    }

    [ComImport, Guid("bf94c121-5b05-4e6f-8000-ba598961414d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMFTransform
    {
        void _0(); void _1(); void _2(); void _3();
        [PreserveSig] int GetOutputStreamInfo(int stream, out MftOutputStreamInfo info);                  // 4
        void _5(); void _6(); void _7(); void _8(); void _9(); void _10();
        [PreserveSig] int GetOutputAvailableType(int stream, int index, out IMFMediaType type);          // 11
        [PreserveSig] int SetInputType(int stream, IMFMediaType type, int flags);                       // 12
        [PreserveSig] int SetOutputType(int stream, IMFMediaType type, int flags);                      // 13
        void _14(); void _15(); void _16(); void _17(); void _18(); void _19();
        [PreserveSig] int ProcessMessage(uint message, IntPtr param);                                    // 20
        [PreserveSig] int ProcessInput(int stream, IMFSample sample, int flags);                        // 21
        [PreserveSig] int ProcessOutput(int flags, int count, ref MftOutputDataBuffer buffer, out int status); // 22 (1 luồng; mảng sẽ bị marshal thành SAFEARRAY)
    }

    [ComImport, Guid("901db4c7-31ce-41a2-85dc-8fa0bf41b8da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ICodecAPI
    {
        void _0(); void _1(); void _2(); void _3(); void _4(); void _5();
        [PreserveSig] int SetValue(in Guid api, [In, MarshalAs(UnmanagedType.Struct)] ref object value); // 6
    }

    /// <summary>Vòng ProcessInput / ProcessOutput chung cho MFT đồng bộ (mã hoá H.264 / AAC của Microsoft).</summary>
    internal abstract class MfEncoder : IDisposable
    {
        private const int MinOutputBytes = 64 * 1024;
        private const int MaxOutputsPerInput = 64;
        private readonly string _name;
        private MftOutputStreamInfo _outInfo;
        protected IMFTransform Mft;

        protected MfEncoder(Guid clsid, string name)
        {
            _name = name;
            Type t = Type.GetTypeFromCLSID(clsid, throwOnError: true)!;
            Mft = (IMFTransform)(Activator.CreateInstance(t) ?? throw new COMException($"Không tạo được bộ mã hoá {name}"));
        }

        protected void Begin()
        {
            Mf.Check(Mft.GetOutputStreamInfo(0, out _outInfo), $"{_name} GetOutputStreamInfo");
            Mft.ProcessMessage(Mf.MsgBeginStreaming, IntPtr.Zero);
            Mft.ProcessMessage(Mf.MsgStartOfStream, IntPtr.Zero);
        }

        /// <summary>Đưa một mẫu vào, lấy hết mẫu nén ra (dữ liệu, thời điểm 100 ns).</summary>
        protected List<(byte[] Data, long Time)> Feed(byte[] data, int length, long time, long duration)
        {
            var outs = new List<(byte[], long)>();
            IMFSample s = Mf.MakeSample(data, length, time, duration);
            try
            {
                int hr = Mft.ProcessInput(0, s, 0);
                if (hr == Mf.ENotAccepting)
                {
                    Drain(outs);
                    hr = Mft.ProcessInput(0, s, 0);
                }
                Mf.Check(hr, $"{_name} ProcessInput");
            }
            finally
            {
                Mf.Release(s);
            }
            Drain(outs);
            return outs;
        }

        private void Drain(List<(byte[], long)> outs)
        {
            for (int i = 0; i < MaxOutputsPerInput; i++)
            {
                bool mftAllocates = (_outInfo.Flags & (Mf.ProvidesSamples | Mf.CanProvideSamples)) != 0;
                IMFSample? mine = mftAllocates ? null : Mf.MakeEmptySample(Math.Max((int)_outInfo.Size, MinOutputBytes));
                var buf = new MftOutputDataBuffer();
                if (mine != null) buf.Sample = Marshal.GetComInterfaceForObject(mine, typeof(IMFSample));
                try
                {
                    int hr = Mft.ProcessOutput(0, 1, ref buf, out _);
                    if (hr == Mf.ENeedMoreInput) return;
                    if (hr == Mf.EStreamChange)
                    {
                        Mf.Check(Mft.GetOutputAvailableType(0, 0, out IMFMediaType t), $"{_name} GetOutputAvailableType");
                        try { Mf.Check(Mft.SetOutputType(0, t, 0), $"{_name} SetOutputType"); }
                        finally { Mf.Release(t); }
                        Mf.Check(Mft.GetOutputStreamInfo(0, out _outInfo), $"{_name} GetOutputStreamInfo");
                        continue;
                    }
                    Mf.Check(hr, $"{_name} ProcessOutput");
                    if (buf.Sample == IntPtr.Zero) continue;
                    IMFSample got = mine ?? (IMFSample)Marshal.GetObjectForIUnknown(buf.Sample);
                    try
                    {
                        got.GetSampleTime(out long t);
                        outs.Add((Mf.ReadSample(got), t));
                    }
                    finally
                    {
                        if (mine == null) Mf.Release(got);
                    }
                }
                finally
                {
                    if (buf.Sample != IntPtr.Zero) Marshal.Release(buf.Sample);
                    if (buf.Events != IntPtr.Zero) Marshal.Release(buf.Events);
                    Mf.Release(mine);
                }
            }
        }

        public void Dispose()
        {
            try { Mft.ProcessMessage(Mf.MsgEndOfStream, IntPtr.Zero); } catch { }
            Mf.Release(Mft);
        }
    }

    /// <summary>H.264 Main, CBR, không khung B (độ trễ thấp ⇒ composition time = 0), khung khoá mỗi gop khung.</summary>
    internal sealed class H264Encoder : MfEncoder
    {
        public H264Encoder(int width, int height, int fps, int kbps, int gop, Action<string> log) : base(Mf.ClsidH264Encoder, "H.264")
        {
            _log = log;
            try
            {
                SetApi(Mf.ApiRateControlMode, 0u); // eAVEncCommonRateControlMode_CBR
                SetApi(Mf.ApiMeanBitRate, (uint)(kbps * 1000));
                SetApi(Mf.ApiGopSize, (uint)gop);
                SetApi(Mf.ApiBPictureCount, 0u);
                SetApi(Mf.ApiLowLatency, true);

                IMFMediaType o = Mf.NewType(Mf.MediaTypeVideo, Mf.VideoH264);
                try
                {
                    o.SetUINT32(Mf.AvgBitrate, (uint)(kbps * 1000));
                    o.SetUINT64(Mf.FrameSize, Mf.Pack(width, height));
                    o.SetUINT64(Mf.FrameRate, Mf.Pack(fps, 1));
                    o.SetUINT64(Mf.PixelAspect, Mf.Pack(1, 1));
                    o.SetUINT32(Mf.InterlaceMode, 2); // progressive
                    o.SetUINT32(Mf.Mpeg2Profile, 77); // Main
                    o.SetUINT32(Mf.MaxKeyframeSpacing, (uint)gop);
                    Mf.Check(Mft.SetOutputType(0, o, 0), "H.264 SetOutputType");
                }
                finally { Mf.Release(o); }

                IMFMediaType i = Mf.NewType(Mf.MediaTypeVideo, Mf.VideoNV12);
                try
                {
                    i.SetUINT64(Mf.FrameSize, Mf.Pack(width, height));
                    i.SetUINT64(Mf.FrameRate, Mf.Pack(fps, 1));
                    i.SetUINT64(Mf.PixelAspect, Mf.Pack(1, 1));
                    i.SetUINT32(Mf.InterlaceMode, 2);
                    Mf.Check(Mft.SetInputType(0, i, 0), "H.264 SetInputType");
                }
                finally { Mf.Release(i); }
                Begin();
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        private readonly Action<string> _log;

        private void SetApi(Guid api, object value)
        {
            // Bộ mã hoá không nhận tuỳ chọn nào thì giữ mặc định của nó, nhưng ghi lại để biết
            if (Mft is not ICodecAPI codec)
            {
                _log("[LiveStream] Bộ mã hoá H.264 không có ICodecAPI — dùng cài đặt mặc định");
                return;
            }
            int hr = codec.SetValue(api, ref value);
            if (hr < 0) _log($"[LiveStream] H.264 bỏ qua tuỳ chọn {api} = {value} (0x{hr:X8})");
        }

        public List<(byte[] Data, long Time)> Encode(byte[] nv12, long time, long duration) => Feed(nv12, nv12.Length, time, duration);
    }

    /// <summary>AAC-LC thô (payload type 0), PCM 16 bit vào.</summary>
    internal sealed class AacEncoder : MfEncoder
    {
        public AacEncoder(int sampleRate, int channels, int kbps) : base(Mf.ClsidAacEncoder, "AAC")
        {
            try
            {
                int block = channels * 2;
                IMFMediaType i = Mf.NewType(Mf.MediaTypeAudio, Mf.AudioPcm);
                try
                {
                    i.SetUINT32(Mf.AudioBits, 16);
                    i.SetUINT32(Mf.AudioRate, (uint)sampleRate);
                    i.SetUINT32(Mf.AudioChannels, (uint)channels);
                    i.SetUINT32(Mf.AudioBlockAlign, (uint)block);
                    i.SetUINT32(Mf.AudioAvgBytes, (uint)(sampleRate * block));
                    Mf.Check(Mft.SetInputType(0, i, 0), "AAC SetInputType");
                }
                finally { Mf.Release(i); }

                IMFMediaType o = Mf.NewType(Mf.MediaTypeAudio, Mf.AudioAac);
                try
                {
                    o.SetUINT32(Mf.AudioBits, 16);
                    o.SetUINT32(Mf.AudioRate, (uint)sampleRate);
                    o.SetUINT32(Mf.AudioChannels, (uint)channels);
                    o.SetUINT32(Mf.AudioAvgBytes, (uint)(kbps * 1000 / 8)); // bộ mã hoá chỉ nhận 96/128/160/192 kbps
                    o.SetUINT32(Mf.AacPayloadType, 0);
                    o.SetUINT32(Mf.AacProfileLevel, 0x29);
                    Mf.Check(Mft.SetOutputType(0, o, 0), "AAC SetOutputType");
                }
                finally { Mf.Release(o); }
                Begin();
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        public List<(byte[] Data, long Time)> Encode(byte[] pcm, int length, long time, long duration) => Feed(pcm, length, time, duration);
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
