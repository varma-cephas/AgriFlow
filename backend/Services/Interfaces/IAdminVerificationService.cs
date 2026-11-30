using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public enum VerificationOutcome
    {
        Success,
        NotFound,
        BadRequest
    }

    public record VerificationResult<T>(VerificationOutcome Outcome, string Message, T? Data = default);

    public interface IAdminVerificationService
    {
        Task<VerificationResult<BusinessVerificationListResponse>> GetBusinessesAsync(
            string? status, CancellationToken ct = default);

        Task<VerificationResult<VerificationDecisionResponse>> ApproveBusinessAsync(
            int adminUserId, int businessId, CancellationToken ct = default);

        Task<VerificationResult<VerificationDecisionResponse>> RejectBusinessAsync(
            int adminUserId, int businessId, string? reason, CancellationToken ct = default);

        Task<VerificationResult<FarmVerificationListResponse>> GetFarmsAsync(
            string? status, CancellationToken ct = default);

        Task<VerificationResult<VerificationDecisionResponse>> ApproveFarmAsync(
            int adminUserId, int farmerId, CancellationToken ct = default);

        Task<VerificationResult<VerificationDecisionResponse>> RejectFarmAsync(
            int adminUserId, int farmerId, string? reason, CancellationToken ct = default);

        Task<List<AgentOptionDto>> GetActiveAgentsAsync(CancellationToken ct = default);

        Task<VerificationResult<FarmVisitRequestResponse>> CreateFarmVisitRequestAsync(
            int adminUserId, int farmerId, CreateFarmVisitRequest req, CancellationToken ct = default);
    }
}
