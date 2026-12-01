using backend.Models.Invoices;

namespace backend.Services.Interfaces
{
    public interface IInvoicesService
    {
        Task<InvoicesResult<BuyerInvoicesResponse>> GetBuyerInvoicesAsync(
            int buyerUserId, InvoicesQuery query, CancellationToken ct = default);

        Task<InvoicesResult<FarmerInvoicesResponse>> GetFarmerInvoicesAsync(
            int userId, string role, FarmerInvoicesQuery query, CancellationToken ct = default);

        Task<InvoicesResult<InvoiceDetailsDto>> GetInvoiceDetailsAsync(
            int userId, string role, int invoiceId, CancellationToken ct = default);

        Task<InvoicesResult<PayInvoiceResultDto>> PayInvoiceAsync(
            int buyerUserId, int invoiceId, PayInvoiceRequest? req, CancellationToken ct = default);
    }
}
