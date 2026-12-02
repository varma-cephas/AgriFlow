using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminDashboardService
    {
        Task<AdminDashboardResponse> GetAsync(CancellationToken ct = default);
    }
}
