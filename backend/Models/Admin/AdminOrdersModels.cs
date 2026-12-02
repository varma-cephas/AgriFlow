namespace backend.Models.Admin
{
    public class AdminOrdersQuery
    {
        /// <summary>Reserved | Placed | Confirmed | Dispatched | Delivered | Invoiced | Paid | Cancelled (empty = all).</summary>
        public string? Status { get; set; }

        /// <summary>Buyer business name contains.</summary>
        public string? Buyer { get; set; }

        /// <summary>Farm name contains.</summary>
        public string? Farm { get; set; }

        /// <summary>Order date from (inclusive).</summary>
        public DateOnly? From { get; set; }

        /// <summary>Order date to (inclusive).</summary>
        public DateOnly? To { get; set; }

        /// <summary>Matches order number, buyer business or farm name.</summary>
        public string? Search { get; set; }

        public int Page { get; set; } = 1;
    }

    public record AdminOrderRowDto(
        int Id,
        string OrderNumber,
        DateTime CreatedAt,
        int BuyerBusinessId,
        string BuyerBusiness,
        string FarmName,         // comma-separated if the order has several farms
        string Item,             // crop name(s)
        decimal Quantity,        // sum of requested quantity
        string Unit,
        decimal TotalAmount,     // RWF
        string Status);

    public record AdminOrdersKpis(
        int OrdersThisMonth,
        decimal OrdersThisMonthValue,   // RWF, excludes cancelled
        int OpenDisputes,
        int CancelledThisMonth,
        int UnpaidInvoicesCount,
        decimal UnpaidInvoicesTotal);   // RWF

    public record AdminOrdersResponse(
        AdminOrdersKpis Kpis,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages,
        List<AdminOrderRowDto> Orders);

    public enum AdminOrdersOutcome { Success, BadRequest }

    public record AdminOrdersResult<T>(AdminOrdersOutcome Outcome, string Message, T? Data = default);
}
