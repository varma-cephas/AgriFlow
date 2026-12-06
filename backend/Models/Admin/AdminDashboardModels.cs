namespace backend.Models.Admin
{
    public record AdminDashboardResponse(
        AdminWaitingVerification WaitingVerification,
        AdminDashboardKpis Kpis,
        List<AdminOrdersWeek> OrdersPerWeek,
        AdminDashboardAttention Attention,
        List<AdminRecentActivity> RecentActivity);

    public record AdminWaitingVerification(
        int Businesses,          // buyer_business Pending
        int Farms);              // self-registered farms still Unverified

    public record AdminUsersByRole(
        int Farmer,
        int Buyer,
        int Agent,
        int Admin,
        int Total);

    public record AdminDashboardKpis(
        AdminUsersByRole UsersByRole,
        int VerifiedBuyers,
        int BuyersWaiting,
        decimal SupplyListedQty,       // Upcoming EstimatedQty + Available AvailableQty (mixed units)
        decimal SupplyListedKg,        // same, converted to kg with UnitSizeKg
        int LiveListings,              // Status = Available
        int UpcomingListings,          // Status = Upcoming
        decimal OrderValueLast30Days); // RWF, sum of invoice amounts issued in the last 30 days

    public record AdminOrdersWeek(
        int Week,                      // 1 = oldest, 8 = current week
        DateOnly From,
        DateOnly To,
        int Delivered,                 // Delivered, Invoiced, Paid
        int InProgress);               // Placed, Confirmed, Dispatched

    public record AdminDashboardAttention(
        int BusinessesToVerify,
        int FarmsToVerify,
        int OpenListingReports,
        int FarmersWithoutAgent,       // Verified farmers with no agent assignment
        int OpenDisputes);

    public record AdminRecentActivity(
        DateTime At,
        string UserName,
        string Role,
        string Action,
        string? Summary,
        string Result);
}
