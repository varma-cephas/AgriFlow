using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminOrdersService
    {
        Task<AdminOrdersResult<AdminOrdersResponse>> GetOrdersAsync(AdminOrdersQuery query, CancellationToken ct = default);
        Task<AdminOrdersResult<List<AdminOrderRowDto>>> ExportOrdersAsync(AdminOrdersQuery query, CancellationToken ct = default);
    }
}
