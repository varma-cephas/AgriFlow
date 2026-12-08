namespace backend.Models.Invoices
{
    // ---------- Requests ----------

    public class InvoicesQuery
    {
        /// <summary>Unpaid | Paid | All (default All). Overdue invoices are included under Unpaid.</summary>
        public string? Status { get; set; }
    }

    public class FarmerInvoicesQuery : InvoicesQuery
    {
        /// <summary>Required when an Agent calls; ignored for a Farmer.</summary>
        public int? FarmerId { get; set; }
    }

    public class PayInvoiceRequest
    {
        /// <summary>MobileMoney | BankTransfer | Cash</summary>
        public string? PaymentMethod { get; set; }

        /// <summary>MoMo transaction ID, bank reference or cash receipt number</summary>
        public string? Reference { get; set; }

        /// <summary>The day the buyer paid; defaults to today</summary>
        public DateOnly? PaidOn { get; set; }
    }

    // ---------- Buyer list ----------

    public record BuyerInvoiceRowDto(
        int Id,
        string InvoiceNumber,
        DateTime IssuedAt,
        int OrderId,
        string OrderNumber,
        string FarmName,
        string CropName,
        decimal QtyAccepted,
        decimal QtyRejected,
        string Unit,
        decimal Amount,          // RWF
        DateOnly DueDate,
        string Status,           // Unpaid | Overdue | Paid
        DateTime? PaidAt,
        bool PaymentPending);    // a reported payment is waiting for an admin

    public record BuyerInvoiceTotals(
        int UnpaidCount,
        decimal UnpaidTotal,
        int DueThisWeekCount,
        decimal DueThisWeek,
        string? NextDueInvoiceNumber,   // earliest unpaid invoice due within 7 days
        DateOnly? NextDueDate,
        int PaidThisMonthCount,
        decimal PaidThisMonth,
        int OverdueCount,
        decimal OverdueTotal);

    // Counts per tab; they ignore the status filter so the tabs stay stable.
    public record InvoiceStatusCounts(int All, int Unpaid, int Paid);

    public record BuyerInvoicesResponse(
        BuyerInvoiceTotals Totals, InvoiceStatusCounts Counts, List<BuyerInvoiceRowDto> Invoices);

    // ---------- Farmer list ----------

    public record FarmerInvoiceRowDto(
        int Id,
        string InvoiceNumber,
        DateTime IssuedAt,
        string BuyerBusiness,
        string BuyerCity,
        int OrderId,
        string OrderNumber,
        decimal QtyAccepted,
        decimal QtyRejected,
        string Unit,
        decimal Amount,          // RWF
        DateOnly DueDate,
        string Status,           // Unpaid | Overdue | Paid
        DateTime? PaidAt,
        bool PaymentPending);    // a reported payment is waiting for an admin

    public record FarmerInvoiceTotals(
        int PaidThisMonthCount,
        decimal PaidThisMonth,
        int WaitingCount,
        decimal WaitingForPayment,
        int OverdueCount,
        decimal Overdue);

    public record FarmerInvoicesResponse(
        FarmerInvoiceTotals Totals, InvoiceStatusCounts Counts, List<FarmerInvoiceRowDto> Invoices);

    // ---------- Details ----------

    public record InvoiceLineDto(
        int OrderItemId,
        string ListingCode,
        string CropName,
        string Grade,
        string Unit,
        decimal UnitPrice,
        decimal? QtyDispatched,
        decimal QtyAccepted,
        decimal QtyRejected,
        string? RejectReason,
        decimal LineTotal);      // accepted × unit price, RWF

    public record InvoiceDetailsDto(
        int Id,
        string InvoiceNumber,
        string Status,           // Unpaid | Overdue | Paid
        DateTime IssuedAt,
        DateOnly DueDate,
        decimal Amount,          // RWF
        DateTime? PaidAt,
        string? PaymentMethod,
        string? PaymentReference,
        int OrderId,
        string OrderNumber,
        string DeliveryAddress,
        int BuyerBusinessId,
        string BuyerBusiness,
        int FarmerId,
        string FarmName,
        List<InvoiceLineDto> Lines,
        List<PaymentDto> Payments);   // newest first

    public record PaymentDto(
        int Id,
        int InvoiceId,
        decimal Amount,          // RWF
        string Method,           // MobileMoney | BankTransfer | Cash
        string Reference,
        DateOnly PaidOn,
        string Status,           // Pending | Confirmed | Rejected
        DateTime SubmittedAt,
        DateTime? ReviewedAt,     // confirmed or rejected at
        string? RejectReason,
        string? ReceiptNumber);   // set when confirmed

    // ---------- Result ----------

    public enum InvoicesOutcome { Success, BadRequest, Forbidden, NotFound, Conflict }

    public record InvoicesResult<T>(InvoicesOutcome Outcome, string Message, T? Data = default);
}
