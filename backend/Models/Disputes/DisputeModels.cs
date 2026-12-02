namespace backend.Models.Disputes
{
    // ---------- Requests ----------

    public class RaiseDisputeRequest
    {
        public int OrderItemId { get; set; }
        public string? FarmerStatement { get; set; }

        /// <summary>Required when an Agent calls; ignored for a Farmer.</summary>
        public int? FarmerId { get; set; }
    }

    public class BuyerStatementRequest
    {
        public string? Statement { get; set; }
    }

    public class ResolveDisputeRequest
    {
        /// <summary>BuyerCheck | FarmSide | Split</summary>
        public string? Outcome { get; set; }
        public string? Note { get; set; }
    }

    public class AdminDisputesQuery
    {
        /// <summary>Open | Resolved | All (default All).</summary>
        public string? Status { get; set; }
    }

    // ---------- Responses ----------

    public record DisputeDto(
        int Id,
        int OrderItemId,
        string Status,
        string? FarmerStatement,
        string? BuyerStatement,
        DateTime CreatedAt);

    public record AdminDisputeRowDto(
        int Id,
        string Status,                 // Open | Resolved
        DateTime CreatedAt,
        int OrderId,
        string OrderNumber,
        int BuyerBusinessId,
        string BuyerBusiness,
        int FarmerId,
        string FarmName,
        int OrderItemId,
        string ListingCode,
        string CropName,
        string Unit,
        decimal UnitPrice,             // RWF
        decimal? QtyDispatched,
        decimal? QtyAccepted,
        decimal? QtyRejected,
        string? RejectReason,
        string? FarmerStatement,
        string? BuyerStatement,
        string? Outcome,
        decimal? BilledQty,
        string? ResolutionNote,
        DateTime? ResolvedAt,
        int? InvoiceId,
        string? InvoiceNumber,
        decimal? InvoiceAmount,        // current amount, RWF
        string? InvoiceStatus);

    public record DisputeStatusCounts(int All, int Open, int Resolved);

    public record AdminDisputesResponse(DisputeStatusCounts Counts, List<AdminDisputeRowDto> Disputes);

    public record ResolveDisputeResultDto(
        int Id,
        string Status,
        string Outcome,
        decimal BilledQty,
        string ResolutionNote,
        DateTime ResolvedAt,
        int InvoiceId,
        string InvoiceNumber,
        decimal PreviousInvoiceAmount, // RWF
        decimal InvoiceAmount);        // RWF

    // ---------- Farmer / buyer views ----------

    public class FarmerDisputesQuery
    {
        /// <summary>Required when an Agent calls; ignored for a Farmer.</summary>
        public int? FarmerId { get; set; }
    }

    public record DisputeSummaryDto(
        int Id,
        string Status,                 // Open | Resolved
        string? FarmerStatement,
        string? BuyerStatement,
        string? Outcome,
        decimal? BilledQty,
        string? ResolutionNote,
        DateTime CreatedAt,
        DateTime? ResolvedAt);

    // A delivered item of the farmer's with a rejected quantity, plus its latest dispute (if any).
    public record FarmerDisputableItemDto(
        int OrderItemId,
        int OrderId,
        string OrderNumber,
        string BuyerBusiness,
        string CropName,
        string Grade,
        string Unit,
        decimal UnitPrice,
        decimal? QtyDispatched,
        decimal? QtyAccepted,
        decimal? QtyRejected,
        string? RejectReason,
        DisputeSummaryDto? Dispute);

    public record BuyerOrderDisputeDto(
        int OrderItemId,
        string FarmName,
        string CropName,
        string Grade,
        string Unit,
        decimal UnitPrice,
        decimal? QtyDispatched,
        decimal? QtyAccepted,
        decimal? QtyRejected,
        string? RejectReason,
        DisputeSummaryDto Dispute);

    // ---------- Result ----------

    public enum DisputesOutcome { Success, Created, BadRequest, Forbidden, NotFound, Conflict }

    public record DisputesResult<T>(DisputesOutcome Outcome, string Message, T? Data = default);
}
