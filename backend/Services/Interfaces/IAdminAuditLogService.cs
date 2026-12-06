using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminAuditLogService
    {
        Task<AdminAuditLogPagedResponse> GetAuditLogsAsync(
            AdminAuditLogQuery query, CancellationToken ct = default);

        Task<IReadOnlyList<AdminAuditLogItemDto>> GetRecentActivityAsync(
            int take = 8, CancellationToken ct = default);

        Task<IReadOnlyList<AdminAuditLogItemDto>> ExportAuditLogsAsync(
            AdminAuditLogQuery query, CancellationToken ct = default);
    }
}
