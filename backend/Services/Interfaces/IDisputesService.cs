using backend.Models.Disputes;

namespace backend.Services.Interfaces
{
    public interface IDisputesService
    {
        Task<DisputesResult<DisputeDto>> RaiseAsync(
            int userId, string role, RaiseDisputeRequest? req, CancellationToken ct = default);

        Task<DisputesResult<DisputeDto>> AddBuyerStatementAsync(
            int buyerUserId, int disputeId, BuyerStatementRequest? req, CancellationToken ct = default);

        Task<DisputesResult<List<FarmerDisputableItemDto>>> GetFarmerDisputesAsync(
            int userId, string role, FarmerDisputesQuery query, CancellationToken ct = default);

        Task<DisputesResult<List<BuyerOrderDisputeDto>>> GetBuyerOrderDisputesAsync(
            int buyerUserId, int orderId, CancellationToken ct = default);

        Task<DisputesResult<AdminDisputesResponse>> GetAdminDisputesAsync(
            AdminDisputesQuery query, CancellationToken ct = default);

        Task<DisputesResult<ResolveDisputeResultDto>> ResolveAsync(
            int adminUserId, int disputeId, ResolveDisputeRequest? req, CancellationToken ct = default);
    }
}
