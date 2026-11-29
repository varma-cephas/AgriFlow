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
    decimal SpendThisMonth,           // RWF
    int UnpaidInvoices,
    decimal UnpaidInvoicesAmount,     // RWF
    decimal AmountDueThisWeek);       // RWF, includes overdue

public record BuyerIncomingWeek(
    int Week,
    DateOnly From,
    DateOnly To,
    decimal ConfirmedKg,
    decimal ReservedKg);

public record BuyerNeedsAttention(
    int DeliveriesToCheck,
    int InvoicesDueSoon,
    int PartlyFilledReservations,
    int NewUpcomingSupply);

public record BuyerRecentOrder(
    int Id,
    string OrderNumber,
    string Status,
    decimal TotalAmount,
    DateOnly? DeliveryDate,
    DateTime CreatedAt,
    List<string> Crops);