using backend.Models.Buyer;

namespace backend.Services.Interfaces;

public interface IBuyerDashboardService
{
    Task<BuyerDashboardResponse?> GetAsync(int businessId, string userName, CancellationToken ct = default);
}