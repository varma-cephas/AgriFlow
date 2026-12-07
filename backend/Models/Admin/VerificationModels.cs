using backend.Models.Auth;

namespace backend.Models.Admin
{
    // ---------- Requests ----------

    public class RejectVerificationRequest
    {
        public string? Reason { get; set; }
    }

    public class CreateFarmVisitRequest
    {
        public int? AgentId { get; set; }
        public DateOnly? VisitBy { get; set; }
        public string? Note { get; set; }
    }

    // ---------- Businesses ----------

    public record BusinessStatusCountsDto(int Pending, int Verified, int Rejected);

    public record BusinessChecksDto(bool RdbCodeLooksValid, bool DuplicateName);

    public record BusinessVerificationItemDto(
        int Id,
        string Name,
        string BusinessType,
        string RdbCompanyCode,
        string Address,
        string City,
        string? ContactName,
        string? Email,
        string? Phone,
        DateTime SubmittedAt,
        string VerificationStatus,
        int? VerifiedByUserId,
        DateTime? VerifiedAt,
        string? RejectionReason,
        BusinessChecksDto Checks,
        int RejectionCount,         // previous rejections; the MaxRejections-th one bans the account
        List<VerificationDocumentDto> Documents   // RDB certificate, if uploaded
    );

    // Extra numbers for the KPI card subtitles (D2)
    public record BusinessStatsDto(int VerifiedThisMonth, int RejectedLast90Days);

    public record BusinessVerificationListResponse(
        int MaxRejections,
        string Status,
        BusinessStatusCountsDto Counts,
        BusinessStatsDto Stats,
        List<BusinessVerificationItemDto> Items
    );

    // ---------- Farms ----------

    public record FarmStatusCountsDto(int Unverified, int Verified, int Rejected);

    public record FarmChecksDto(bool NationalIdUsedElsewhere, bool UpiUsedElsewhere);

    public record FarmVerificationItemDto(
        int FarmerId,
        string FarmerName,
        string? Phone,
        string FarmName,
        string NationalIdMasked,
        string LandUpi,
        string Province,
        string District,
        string Sector,
        string Cell,
        string Village,
        string MainCrops,
        decimal? FarmSizeHa,
        string? CooperativeName,
        string? CooperativeMemberNo,
        DateTime SubmittedAt,
        string VerificationStatus,
        int? VerifiedByUserId,
        DateTime? VerifiedAt,
        string? RejectionReason,
        int OpenVisitRequests,
        FarmChecksDto Checks,
        int RejectionCount,         // previous rejections; the MaxRejections-th one bans the account
        List<VerificationDocumentDto> Documents,  // land title / ID photo, if uploaded
        List<FarmVisitHistoryDto> Visits   // newest first
    );

    // One agent visit for a farm. Note is the admin's note while Requested,
    // the agent's findings once Done, or the agent's reason once Cancelled (couldn't verify).
    public record FarmVisitHistoryDto(
        int Id,
        string AgentName,
        DateOnly VisitBy,
        string Status,              // Requested | Done | Cancelled
        string? Note,
        DateTime RequestedAt,
        DateTime? CompletedAt
    );

    // Extra numbers for the KPI card subtitles (D2b).
    // VerifiedTotal / VerifiedByAgents include agent-registered farms (auto-verified);
    // Counts only cover the self-registered queue.
    public record FarmStatsDto(
        int VerifiedTotal,
        int VerifiedByAgents,
        int RejectedLast90Days,
        int VisitsDueThisWeek
    );

    public record FarmVerificationListResponse(
        int MaxRejections,
        string Status,
        FarmStatusCountsDto Counts,
        int OpenVisitRequests,
        FarmStatsDto Stats,
        List<FarmVerificationItemDto> Items
    );

    // ---------- Decisions ----------

    public record VerificationDecisionResponse(
        int Id,
        string VerificationStatus,
        int? VerifiedByUserId,
        DateTime? VerifiedAt,
        string? RejectionReason,
        string Message,
        bool AccountBanned = false   // true when this rejection reached the limit and deactivated the account
    );

    public record AgentOptionDto(int Id, string FullName, string? JobTitle);

    public record FarmVisitRequestResponse(
        int Id,
        int FarmerId,
        int AgentId,
        string AgentName,
        int RequestedByUserId,
        DateOnly VisitBy,
        string? Note,
        string Status,
        DateTime CreatedAt
    );
}
