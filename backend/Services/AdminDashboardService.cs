using backend.Data;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class AdminDashboardService(AppDbContext db) : IAdminDashboardService
    {
        private const int Weeks = 8;
        private static readonly string[] DeliveredStatuses = ["Delivered", "Invoiced", "Paid"];
        private static readonly string[] InProgressStatuses = ["Placed", "Confirmed", "Dispatched"];

        // GET /api/admin/dashboard
        // The queries run one after the other, because one DbContext cannot run two at once.
        public async Task<AdminDashboardResponse> GetAsync(CancellationToken ct = default)
        {
            var now = DateTime.UtcNow;
            var today = DateOnly.FromDateTime(now);

            // ---------- Verification ----------
            var businessesPending = await db.BuyerBusinesses.AsNoTracking()
                .CountAsync(b => b.VerificationStatus == "Pending", ct);

            var businessesVerified = await db.BuyerBusinesses.AsNoTracking()
                .CountAsync(b => b.VerificationStatus == "Verified", ct);

            // Self-registered farms only; agent-registered farms do not go through admin verification.
            var farmsPending = await db.FarmerProfiles.AsNoTracking()
                .CountAsync(f => f.VerificationStatus == "Unverified" && f.RegisteredByAgentId == null, ct);

            // ---------- Users by role ----------
            var roleCounts = await db.Users.AsNoTracking()
                .GroupBy(u => u.Role)
                .Select(g => new { Role = g.Key, Count = g.Count() })
                .ToListAsync(ct);

            int RoleCount(string role) => roleCounts.FirstOrDefault(r => r.Role == role)?.Count ?? 0;

            var usersByRole = new AdminUsersByRole(
                RoleCount("Farmer"),
                RoleCount("Buyer"),
                RoleCount("Agent"),
                RoleCount("Admin"),
                roleCounts.Sum(r => r.Count));

            // ---------- Supply listed ----------
            var liveListings = db.Listings.AsNoTracking()
                .Where(l => l.Status == "Upcoming" || l.Status == "Available");

            var supply = await liveListings
                .GroupBy(_ => 1)
                .Select(g => new
                {
                    Upcoming = g.Count(l => l.Status == "Upcoming"),
                    Available = g.Count(l => l.Status == "Available"),
                    Qty = g.Sum(l => l.Status == "Upcoming" ? (l.EstimatedQty ?? 0m) : l.AvailableQty),
                    Kg = g.Sum(l => (l.Status == "Upcoming" ? (l.EstimatedQty ?? 0m) : l.AvailableQty)
                                    * (l.UnitSizeKg ?? (l.Unit == "kg" ? 1m : 0m)))
                })
                .FirstOrDefaultAsync(ct);

            // ---------- Order value, last 30 days (RWF) ----------
            var since30 = now.AddDays(-30);
            var orderValue = await db.Invoices.AsNoTracking()
                .Where(i => i.IssuedAt >= since30)
                .SumAsync(i => (decimal?)i.Amount, ct) ?? 0m;

            // ---------- Orders per week: 8 rolling 7-day windows ending today ----------
            var firstDay = today.AddDays(-(Weeks * 7 - 1));
            var windowStart = firstDay.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

            var weekCounts = await db.Orders.AsNoTracking()
                .Where(o => o.CreatedAt >= windowStart
                            && (DeliveredStatuses.Contains(o.Status) || InProgressStatuses.Contains(o.Status)))
                .GroupBy(o => new { Index = EF.Functions.DateDiffDay(windowStart, o.CreatedAt) / 7, o.Status })
                .Select(g => new { g.Key.Index, g.Key.Status, Count = g.Count() })
                .ToListAsync(ct);

            var ordersPerWeek = new List<AdminOrdersWeek>(Weeks);
            for (var w = 0; w < Weeks; w++)
            {
                var from = firstDay.AddDays(w * 7);
                var rows = weekCounts.Where(r => r.Index == w).ToList();
                ordersPerWeek.Add(new AdminOrdersWeek(
                    w + 1,
                    from,
                    from.AddDays(6),
                    rows.Where(r => DeliveredStatuses.Contains(r.Status)).Sum(r => r.Count),
                    rows.Where(r => InProgressStatuses.Contains(r.Status)).Sum(r => r.Count)));
            }

            // ---------- Attention ----------
            var openReports = await db.ListingReports.AsNoTracking()
                .CountAsync(r => r.Status == "Open", ct);

            var farmersWithoutAgent = await db.FarmerProfiles.AsNoTracking()
                .CountAsync(f => f.VerificationStatus == "Verified"
                                 && !db.AgentFarmerAssignments.Any(a => a.FarmerId == f.UserId), ct);

            var openDisputes = await db.Disputes.AsNoTracking()
                .CountAsync(d => d.Status == "Open", ct);

            // ---------- Recent activity: latest 5 audit rows ----------
            var recentActivity = await (
                    from a in db.AuditLogs.AsNoTracking()
                    join u in db.Users.AsNoTracking() on a.ActorUserId equals u.Id into users
                    from u in users.DefaultIfEmpty()
                    orderby a.At descending, a.Id descending
                    select new AdminRecentActivity(
                        a.At,
                        u != null ? u.FullName : "Unknown user",
                        u != null ? u.Role : "-",
                        a.Action,
                        a.Summary,
                        a.Result))
                .Take(5)
                .ToListAsync(ct);

            return new AdminDashboardResponse(
                new AdminWaitingVerification(businessesPending, farmsPending),
                new AdminDashboardKpis(
                    usersByRole,
                    businessesVerified,
                    businessesPending,
                    supply?.Qty ?? 0m,
                    supply?.Kg ?? 0m,
                    supply?.Available ?? 0,
                    supply?.Upcoming ?? 0,
                    orderValue),
                ordersPerWeek,
                new AdminDashboardAttention(
                    businessesPending,
                    farmsPending,
                    openReports,
                    farmersWithoutAgent,
                    openDisputes),
                recentActivity);
        }
    }
}
