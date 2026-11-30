namespace backend.Models.Buyer;

public record BuyerDashboardResponse(
    string BusinessName,
    string VerificationStatus,
    string UserName,
    BuyerDashboardKpis Kpis,
    List<BuyerIncomingWeek> IncomingSupply,
    BuyerNeedsAttention NeedsAttention,
    List<BuyerRecentOrder> RecentOrders,
    int UpcomingHarvestsAvailable);

public record BuyerDashboardKpis(
    int OpenOrders,
    int OpenOrdersArrivingThisWeek,
    int ReservationCount,
    decimal ReservedValue,            // RWF, estimated
    decimal ReservedKg,
    int ReservedFarms,
    int ReservedCrops,
    decimal SpendThisMonth,           // RWF, invoices issued this month
    int UnpaidInvoices,
    decimal UnpaidInvoicesAmount,     // RWF
    decimal AmountDueThisWeek);       // RWF, includes overdue

public record BuyerIncomingWeek(
    int Week,
    DateOnly From,
    DateOnly To,
    decimal ConfirmedKg,
    decimal ReservedKg);

// Kind: DeliveryCheck, InvoiceDue, PartlyFilled, NewSupply
public record BuyerAttentionItem(
    string Kind,
    string Title,
    string Detail,
    int? OrderId,
    int? ListingId);

public record BuyerNeedsAttention(
    int DeliveriesToCheck,
    int InvoicesDueSoon,
    int PartlyFilledReservations,
    int NewUpcomingSupply,
    List<BuyerAttentionItem> Items);

public record BuyerRecentOrder(
    int Id,
    string OrderNumber,
    string Status,
    string StatusNote,
    decimal TotalAmount,
    DateOnly? DeliveryDate,
    DateTime CreatedAt,
    string ItemName,
    string ListingCode,
    string FarmName,
    string QuantityText,
    int ItemCount);