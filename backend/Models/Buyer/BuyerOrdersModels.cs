namespace backend.Models.Buyer
{
    // ---------- Requests ----------

    public class BuyerOrdersQuery
    {
        /// <summary>All | Reserved | Placed | Confirmed | Dispatched | Delivered | Cancelled</summary>
        public string? Status { get; set; }

        /// <summary>Matches order number, crop name, listing code or farm name.</summary>
        public string? Search { get; set; }

        /// <summary>Exact farm name, as returned in BuyerOrdersResponse.Farms.</summary>
        public string? Farm { get; set; }

        public DateOnly? From { get; set; }
        public DateOnly? To { get; set; }

        public int Page { get; set; } = 1;
    }

    public class CancelOrderRequest
    {
        public string? Reason { get; set; }
    }

    public class DeliveryCheckRequest
    {
        public List<DeliveryCheckItem>? Items { get; set; }
    }

    public class DeliveryCheckItem
    {
        public int OrderItemId { get; set; }
        public decimal QtyAccepted { get; set; }
        public decimal QtyRejected { get; set; }
        public string? RejectReason { get; set; }
        public string? Note { get; set; }
    }

    // ---------- Responses ----------

    public record OrderFarmDto(string Name, string Farmer, string District, string? Phone);

    public record OrderItemDetailDto(
        int OrderItemId,
        string CropName,
        string Grade,
        string Unit,
        decimal UnitPrice,
        decimal QtyRequested,
        decimal? QtyConfirmed,
        decimal? QtyDispatched,
        decimal? QtyAccepted,
        decimal? QtyRejected,
        string? RejectReason,
        string? VehicleInfo,
        string Status);

    public record OrderTimelineDto(
        DateTime PlacedAt,
        DateTime? ConfirmedAt,
        DateTime? DispatchedAt,
        DateTime? DeliveredAt);

    public record InvoiceSummaryDto(string InvoiceNumber, decimal Amount, string Status, DateOnly DueDate);

    public record BuyerOrderDetailsDto(
        int Id,
        string OrderNumber,
        string Status,
        decimal TotalAmount,
        OrderFarmDto? Farm,
        IReadOnlyList<OrderItemDetailDto> Items,
        DateOnly? DeliveryDate,
        string DeliveryAddress,
        string? VehicleInfo,
        OrderTimelineDto Timeline,
        InvoiceSummaryDto? Invoice,
        bool CanCheckDelivery);

    public record DeliveryCheckResultDto(string InvoiceNumber, decimal Amount, DateOnly DueDate);

    public record BuyerOrderDto(
        int Id,
        string OrderNumber,
        DateTime CreatedAt,
        string CropName,
        string Grade,
        string ListingCode,
        string FarmName,
        decimal QtyRequested,
        decimal? QtyConfirmed,
        string Unit,
        decimal Total,
        string Status,
        string StatusNote,
        bool CanCancel,
        bool CanCheckDelivery,
        bool CanViewInvoice);

    public record BuyerOrderStatusCounts(
        int All,
        int Reserved,
        int Placed,
        int Confirmed,
        int Dispatched,
        int Delivered,
        int Cancelled);

    public record BuyerOrdersResponse(
        IReadOnlyList<BuyerOrderDto> Items,
        int Page,
        int PageSize,
        int TotalCount,
        BuyerOrderStatusCounts Counts,
        IReadOnlyList<string> Farms);

    // ---------- Service result ----------

    public enum BuyerOrdersOutcome { Success, BadRequest, Forbidden, NotFound, Conflict }

    public record BuyerOrdersResult<T>(BuyerOrdersOutcome Outcome, string Message, T? Data = default);
}
