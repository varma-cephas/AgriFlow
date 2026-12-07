namespace backend.Models.Admin
{
    public class AdminPaymentsQuery
    {
        /// <summary>Pending (default) | Confirmed | Rejected | All</summary>
        public string? Status { get; set; }
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 20;
    }

    public class RejectPaymentRequest
    {
        public string? Reason { get; set; }
    }

    public record AdminPaymentRowDto(
        int Id,
        int InvoiceId,
        string InvoiceNumber,
        decimal InvoiceAmount,   // RWF, the invoice total now
        decimal Amount,          // RWF, the amount when the payment was reported
        string InvoiceStatus,    // Unpaid | Paid
        int OrderId,
        string OrderNumber,
        string BuyerBusiness,
        string FarmName,
        string Method,           // MobileMoney | BankTransfer | Cash
        string Reference,
        DateOnly PaidOn,
        string Status,           // Pending | Confirmed | Rejected
        string SubmittedBy,
        DateTime SubmittedAt,
        string? ReviewedBy,
        DateTime? ReviewedAt,
        string? RejectReason,
        string? ReceiptNumber);

    public record AdminPaymentCounts(int Pending, int Confirmed, int Rejected);

    public record AdminPaymentsResponse(
        AdminPaymentCounts Counts, int TotalCount, int Page, int PageSize, List<AdminPaymentRowDto> Items);

    public enum AdminPaymentsOutcome { Success, BadRequest, NotFound, Conflict }

    public record AdminPaymentsResult<T>(AdminPaymentsOutcome Outcome, string Message, T? Data = default);
}
