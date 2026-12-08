using backend.Models.Privacy;

namespace backend.Services.Interfaces
{
    public interface IPrivacyService
    {
        Task<PrivacyResult<PrivacyStatusDto>> GetStatusAsync(int userId, CancellationToken ct = default);

        /// <summary>Records that the user accepted the current privacy notice.</summary>
        Task<PrivacyResult<PrivacyStatusDto>> AcceptAsync(int userId, CancellationToken ct = default);

        /// <summary>Everything AgriFlow holds about the user, as one JSON document.</summary>
        Task<PrivacyResult<object>> ExportAsync(int userId, CancellationToken ct = default);

        Task<PrivacyResult<PrivacyStatusDto>> RequestErasureAsync(int userId, RequestErasureRequest req, CancellationToken ct = default);

        Task<PrivacyResult<PrivacyStatusDto>> CancelErasureAsync(int userId, CancellationToken ct = default);

        // Admin
        Task<PrivacyResult<AdminPrivacyRequestListResponse>> GetRequestsAsync(string? status, CancellationToken ct = default);

        /// <summary>Erases the user's personal data; orders, invoices and payments stay, without the name.</summary>
        Task<PrivacyResult<AdminPrivacyRequestDto>> CompleteAsync(int adminId, int requestId, string? note, CancellationToken ct = default);

        Task<PrivacyResult<AdminPrivacyRequestDto>> RejectAsync(int adminId, int requestId, string? note, CancellationToken ct = default);
    }
}
