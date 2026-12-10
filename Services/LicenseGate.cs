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
using System.Linq;

namespace MinNote.Services;

public enum GateState { Checking, Allowed, Locked }

/// <summary>
/// Quyết định có cho dùng một tính năng MinNote hay không. Chỉ tin license có chữ ký admin (cache đã ký hoặc
/// kết quả online) hoặc máy quản trị đã xác minh khóa ký ECDSA.
/// </summary>
public static class LicenseGate
{
    public const string Whiteboard = "whiteboard";
    public const string Mindmap = "mindmap";
    public const string Bank = "bank";
    public const string Tikz = "tikz";

    public static (GateState State, string Reason) Evaluate(LicenseInfo? info, string featureId, bool onlineCheckDone)
    {
        if (info != null && info.IsAdminMachine)
            return (GateState.Allowed, string.Empty);

        // Dùng thử miễn phí 1 ngày cho máy mới cài đặt (chỉ gán trong bộ nhớ sau khi xác minh LocalTrialService)
        if (info != null && info.IsLocalTrial)
        {
            if (info.IsTrialTampered)
                return (GateState.Locked, "Phát hiện đồng hồ hệ thống bị chỉnh lùi hoặc dữ liệu dùng thử không hợp lệ. Vui lòng đồng bộ lại giờ hệ thống và gửi Mã máy bên dưới cho Quản trị viên để kích hoạt.");

            if (!info.IsActive)
            {
                string trialKind = info.IsGiftTrial && !string.IsNullOrWhiteSpace(info.TrialGiftLabel)
                    ? info.TrialGiftLabel
                    : "dùng thử 1 ngày";
                return (GateState.Locked, $"Thời gian {trialKind} cho máy này đã kết thúc ({info.Expiry}). Nhập khóa tặng dùng thử từ Admin hoặc gửi Mã máy bên dưới để kích hoạt bản quyền.");
            }

            return IsGranted(info, featureId)
                ? (GateState.Allowed, string.Empty)
                : (GateState.Locked, "Gói dùng thử hiện tại không gồm tính năng này. Liên hệ Quản trị viên để nâng cấp.");
        }

        if (info == null || !info.IsServerSigned)
        {
            if (!onlineCheckDone) return (GateState.Checking, "Đang kiểm tra bản quyền…");
            string status = (info?.Status ?? "").ToLowerInvariant();
            return (GateState.Locked, status switch
            {
                "unregistered" => "Máy này chưa được cấp quyền MinNote. Gửi Mã máy bên dưới cho Quản trị viên để kích hoạt.",
                _ when info?.Offline == true => "Cần kết nối mạng để xác thực bản quyền lần đầu. Kết nối mạng rồi bấm \"Kiểm tra lại\".",
                _ => info?.Message is { Length: > 0 } m ? m : "Không xác thực được bản quyền."
            });
        }

        if (!info.IsActive)
        {
            bool revoked = string.Equals(info.Status, "revoked", StringComparison.OrdinalIgnoreCase);
            return (GateState.Locked, revoked
                ? "Bản quyền của máy này đã bị Quản trị viên khóa."
                : $"Bản quyền đã hết hạn ({info.Expiry}). Liên hệ Quản trị viên để gia hạn.");
        }

        return IsGranted(info, featureId)
            ? (GateState.Allowed, string.Empty)
            : (GateState.Locked, "Gói bản quyền hiện tại không gồm tính năng này. Liên hệ Quản trị viên để nâng cấp.");
    }

    public static bool IsGranted(LicenseInfo? info, string featureId)
    {
        if (info == null) return false;
        if (info.IsAdminMachine) return true;

        string tier = (info.Tier ?? "").Trim().ToUpperInvariant();
        if (tier is "ULTRA" or "VIP" or "PREMIUM") return true;

        if (info.Features is { Count: > 0 })
        {
            bool isWhiteboardOrMindmap = string.Equals(featureId, Whiteboard, StringComparison.OrdinalIgnoreCase)
                                         || string.Equals(featureId, Mindmap, StringComparison.OrdinalIgnoreCase);
            return info.Features.Any(f =>
                string.Equals(f, featureId, StringComparison.OrdinalIgnoreCase)
                || string.Equals(f, "all", StringComparison.OrdinalIgnoreCase)
                || (isWhiteboardOrMindmap && string.Equals(f, "minnote", StringComparison.OrdinalIgnoreCase)));
        }

        return FeatureGateService.Packages.TryGetValue(tier, out var pkg)
               && pkg.IncludedFeatureIds.Contains(featureId, StringComparer.OrdinalIgnoreCase);
    }

    public static string? RequiredFeatureForMessage(string msgType)
    {
        if (string.IsNullOrWhiteSpace(msgType)) return null;

        return msgType switch
        {
            // Cho phép các thông điệp cửa sổ / vòng đời / trạng thái thụ động không mang đặc quyền
            "WINDOW_MINIMIZE"
                or "WINDOW_MAXIMIZE"
                or "WINDOW_CLOSE"
                or "TOGGLE_FULLSCREEN"
                or "PROJECTOR_SET_ON"
                or "PROJECTOR_SET_AREA"
                or "PROJECTOR_SNAPSHOT"
                or "PROJECTOR_BANDS"
                or "PERSIST_HOST_REPLY"
                or "PERSIST_DIRTY_STATE"
                or "MN_CAPABILITY_GET" => null,

            // Ngân hàng câu hỏi
            "GET_QUESTION_BANK_DATA"
                or "MEA_QB_LIST"
                or "MEA_QB_SAVE_QUESTION" => Bank,

            // Hình vẽ TikZ / Hình học
            "RENDER_TIKZ"
                or "TRACE_TIKZ" => Tikz,
            _ when msgType.StartsWith("MEA_FIG_", StringComparison.Ordinal) => Tikz,

            // Sơ đồ tư duy
            "NAVIGATE_TO_MINDMAP"
                or "GENERATE_AI_MINDMAP"
                or "CAPTURE_MINDMAP"
                or "DOWNLOAD_MINDMAP_SVG" => Mindmap,

            // Các lệnh chức năng bảng viết / xuất tệp / Media
            "SAVE_MEDIA_FILE"
                or "PICK_VIDEO"
                or "COPY_EMF_SELECTION"
                or "SAVE_EMF_FILE"
                or "INSERT_TO_MEA" => Whiteboard,

            _ when msgType.StartsWith("MEA_", StringComparison.Ordinal)
                || msgType.StartsWith("REC_", StringComparison.Ordinal)
                || msgType.StartsWith("PERSIST_", StringComparison.Ordinal) => Whiteboard,

            // Fail-closed: mọi lệnh IPC không xác định khác đều phải qua kiểm tra bản quyền Whiteboard
            _ => Whiteboard
        };
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
