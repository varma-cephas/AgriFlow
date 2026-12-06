using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class AdminOrdersService(AppDbContext db) : IAdminOrdersService
    {
        private const int PageSize = 20;
        private static readonly string[] OrderStatuses =
            ["Reserved", "Placed", "Confirmed", "Dispatched", "Delivered", "Invoiced", "Paid", "Cancelled"];

        // =================================================================
        // GET /api/admin/orders
        // =================================================================
        public async Task<AdminOrdersResult<AdminOrdersResponse>> GetOrdersAsync(
            AdminOrdersQuery query, CancellationToken ct = default)
        {
            var (orders, error) = Filter(query);
            if (orders is null)
                return new(AdminOrdersOutcome.BadRequest, error!);

            var page = query.Page < 1 ? 1 : query.Page;

            var totalCount = await orders.CountAsync(ct);

            var rows = await ToRowsAsync(orders
                .OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id)
                .Skip((page - 1) * PageSize)
                .Take(PageSize), ct);

            // ---- KPIs (ignore the filters) ----
            var now = DateTime.UtcNow;
            var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);

            var thisMonth = db.Orders.Where(o => o.CreatedAt >= monthStart);
            var unpaid = db.Invoices.Where(i => i.Status == "Unpaid");

            var kpis = new AdminOrdersKpis(
                OrdersThisMonth: await thisMonth.CountAsync(o => o.Status != "Cancelled", ct),
                OrdersThisMonthValue: await thisMonth.Where(o => o.Status != "Cancelled").SumAsync(o => (decimal?)o.TotalAmount, ct) ?? 0,
                OpenDisputes: await db.Disputes.CountAsync(d => d.Status == "Open", ct),
                CancelledThisMonth: await thisMonth.CountAsync(o => o.Status == "Cancelled", ct),
                UnpaidInvoicesCount: await unpaid.CountAsync(ct),
                UnpaidInvoicesTotal: await unpaid.SumAsync(i => (decimal?)i.Amount, ct) ?? 0);

            var totalPages = (int)Math.Ceiling(totalCount / (double)PageSize);

            return new(AdminOrdersOutcome.Success, "OK",
                new AdminOrdersResponse(kpis, page, PageSize, totalCount, totalPages, rows));
        }

        // =================================================================
        // GET /api/export/admin/orders  – same filters as the list, every matching order
        // =================================================================
        public async Task<AdminOrdersResult<List<AdminOrderRowDto>>> ExportOrdersAsync(
            AdminOrdersQuery query, CancellationToken ct = default)
        {
            var (orders, error) = Filter(query);
            if (orders is null)
                return new(AdminOrdersOutcome.BadRequest, error!);

            var rows = await ToRowsAsync(orders
                .OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id), ct);

            return new(AdminOrdersOutcome.Success, "OK", rows);
        }

        // Returns (query, null) or (null, error message). Filters run in SQL.
        private (IQueryable<Order>? Orders, string? Error) Filter(AdminOrdersQuery query)
        {
            string? status = null;
            if (!string.IsNullOrWhiteSpace(query.Status) &&
                !query.Status.Trim().Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                status = OrderStatuses.FirstOrDefault(s => s.Equals(query.Status.Trim(), StringComparison.OrdinalIgnoreCase));
                if (status is null)
                    return (null, $"Status must be one of: {string.Join(", ", OrderStatuses)}.");
            }

            if (query.From is not null && query.To is not null && query.From > query.To)
                return (null, "'from' must be on or before 'to'.");

            var orders = db.Orders.AsNoTracking();

            if (status is not null)
                orders = orders.Where(o => o.Status == status);

            var buyer = query.Buyer?.Trim();
            if (!string.IsNullOrEmpty(buyer))
                orders = orders.Where(o => o.BuyerBusiness.Name.Contains(buyer));

            var farm = query.Farm?.Trim();
            if (!string.IsNullOrEmpty(farm))
                orders = orders.Where(o => o.Items.Any(i => i.Listing.Farmer.FarmName.Contains(farm)));

            if (query.From is not null)
            {
                var from = query.From.Value.ToDateTime(TimeOnly.MinValue);
                orders = orders.Where(o => o.CreatedAt >= from);
            }
            if (query.To is not null)
            {
                var toExclusive = query.To.Value.AddDays(1).ToDateTime(TimeOnly.MinValue);
                orders = orders.Where(o => o.CreatedAt < toExclusive);
            }

            var search = query.Search?.Trim();
            if (!string.IsNullOrEmpty(search))
                orders = orders.Where(o =>
                    o.OrderNumber.Contains(search) ||
                    o.BuyerBusiness.Name.Contains(search) ||
                    o.Items.Any(i => i.Listing.Farmer.FarmName.Contains(search)));

            return (orders, null);
        }

        // One row per order, with its farms / crops / quantity summed from the items.
        private async Task<List<AdminOrderRowDto>> ToRowsAsync(IQueryable<Order> orderedOrders, CancellationToken ct)
        {
            var headers = await orderedOrders
                .Select(o => new
                {
                    o.Id, o.OrderNumber, o.CreatedAt, o.BuyerBusinessId,
                    BuyerBusiness = o.BuyerBusiness.Name, o.TotalAmount, o.Status
                })
                .ToListAsync(ct);

            var ids = headers.Select(h => h.Id).ToList();
            var items = await db.OrderItems.AsNoTracking()
                .Where(i => ids.Contains(i.OrderId))
                .Select(i => new
                {
                    i.OrderId, i.Status, i.QtyRequested, i.QtyConfirmed,
                    FarmName = i.Listing.Farmer.FarmName, CropName = i.Listing.Crop.Name, i.Listing.Unit
                })
                .ToListAsync(ct);
            var itemsByOrder = items.ToLookup(i => i.OrderId);

            return headers.Select(h =>
            {
                var all = itemsByOrder[h.Id].ToList();
                // Show live items; a fully cancelled order still shows what was ordered.
                var lines = all.Where(i => i.Status != "Cancelled").ToList();
                if (lines.Count == 0) lines = all;

                return new AdminOrderRowDto(
                    h.Id, h.OrderNumber, h.CreatedAt, h.BuyerBusinessId, h.BuyerBusiness,
                    FarmName: string.Join(", ", lines.Select(l => l.FarmName).Distinct()),
                    Item: string.Join(", ", lines.Select(l => l.CropName).Distinct()),
                    Quantity: lines.Sum(l => l.QtyConfirmed ?? l.QtyRequested),
                    Unit: string.Join(", ", lines.Select(l => l.Unit).Distinct()),
                    h.TotalAmount, h.Status);
            }).ToList();
        }
    }
}