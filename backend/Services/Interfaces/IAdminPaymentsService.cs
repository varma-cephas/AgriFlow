using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminPaymentsService
    {
        Task<AdminPaymentsResult<AdminPaymentsResponse>> GetPaymentsAsync(AdminPaymentsQuery query, CancellationToken ct = default);

        Task<AdminPaymentsResult<AdminPaymentRowDto>> ConfirmAsync(int adminUserId, int paymentId, CancellationToken ct = default);

        Task<AdminPaymentsResult<AdminPaymentRowDto>> RejectAsync(int adminUserId, int paymentId, string? reason, CancellationToken ct = default);
    }
}
