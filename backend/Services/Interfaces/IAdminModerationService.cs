using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminModerationService
    {
        Task<ModerationResult<ModerationResponse>> GetModerationAsync(ModerationQuery query, CancellationToken ct = default);
        Task<ModerationResult<HideListingResponse>> HideListingAsync(int adminUserId, int listingId, string? reason, CancellationToken ct = default);
        Task<ModerationResult<KeepReportResponse>> KeepReportAsync(int adminUserId, int reportId, string? note, CancellationToken ct = default);
    }
}
