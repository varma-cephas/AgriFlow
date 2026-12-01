using backend.Data;
using backend.Data.Entities;
using backend.Models.Buyer;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Text;

namespace backend.Services
{
    public class BuyerOrdersService(AppDbContext db) : IBuyerOrdersService
    {
        private const int PageSize = 10;
        private const string AuditEntity = "Order";

        private static readonly string[] Statuses =
            ["Reserved", "Placed", "Confirmed", "Dispatched", "Delivered", "Cancelled"];

        // Built with an object initializer (not a constructor) so EF can keep filtering on it in SQL.
        private sealed class OrderRow
        {
            public int OrderId { get; init; }
            public string OrderNumber { get; init; } = "";
            public DateTime CreatedAt { get; init; }
            public string CropName { get; init; } = "";
            public string Grade { get; init; } = "";
            public string ListingCode { get; init; } = "";
            public string FarmName { get; init; } = "";
            public decimal QtyRequested { get; init; }
            public decimal? QtyConfirmed { get; init; }
            public string Unit { get; init; } = "";
            public decimal Total { get; init; }
            public string Status { get; init; } = "";
            public string? CancelType { get; init; }
            public string? CancelReason { get; init; }
            public bool HasInvoice { get; init; }
        }

        // =================================================================
        // GET /api/buyer/orders
        // =================================================================
        public async Task<BuyerOrdersResult<BuyerOrdersResponse>> GetOrdersAsync(
            int buyerUserId, BuyerOrdersQuery query, CancellationToken ct = default)
        {
            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(BuyerOrdersOutcome.Forbidden, "Your account is not linked to a business.");

            var (rows, status, error) = BuildFiltered(businessId.Value, query);
            if (rows is null)
                return new(BuyerOrdersOutcome.BadRequest, error!);

            var page = query.Page < 1 ? 1 : query.Page;

            // ---- counts per status (ignore the status filter so tabs stay stable) ----
            var grouped = await rows
                .GroupBy(r => r.Status)
                .Select(g => new { Status = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

            int C(string s) => grouped.TryGetValue(s, out var n) ? n : 0;
            var counts = new BuyerOrderStatusCounts(
                grouped.Values.Sum(),
                C("Reserved"), C("Placed"), C("Confirmed"), C("Dispatched"), C("Delivered"), C("Cancelled"));

            // ---- page ----
            if (status is not null)
                rows = rows.Where(r => r.Status == status);

            var totalCount = status is null ? counts.All : C(status);

            var pageRows = await Sorted(rows)
                .Skip((page - 1) * PageSize)
                .Take(PageSize)
                .ToListAsync(ct);

            // ---- every farm this business has ordered from (Farm dropdown; not filtered) ----
            var farms = await BaseRows(businessId.Value)
                .Select(r => r.FarmName)
                .Distinct()
                .OrderBy(n => n)
                .ToListAsync(ct);

            return new(BuyerOrdersOutcome.Success, "OK",
                new BuyerOrdersResponse(pageRows.Select(ToDto).ToList(), page, PageSize, totalCount, counts, farms));
        }

        // =================================================================
        // GET /api/buyer/orders/export  – same filters as the list, every matching order
        // =================================================================
        public async Task<BuyerOrdersResult<string>> ExportOrdersCsvAsync(
            int buyerUserId, BuyerOrdersQuery query, CancellationToken ct = default)
        {
            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(BuyerOrdersOutcome.Forbidden, "Your account is not linked to a business.");

            var (rows, status, error) = BuildFiltered(businessId.Value, query);
            if (rows is null)
                return new(BuyerOrdersOutcome.BadRequest, error!);

            if (status is not null)
                rows = rows.Where(r => r.Status == status);

            var list = await Sorted(rows).ToListAsync(ct);

            var sb = new StringBuilder();
            sb.AppendLine("Order number,Created at (UTC),Crop,Grade,Listing code,Farm,Qty requested,Qty confirmed,Unit,Total (RWF),Status,Status note,Invoice");

            foreach (var item in list.Select(ToDto))
            {
                sb.AppendJoin(',',
                    Csv(item.OrderNumber),
                    item.CreatedAt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
                    Csv(item.CropName),
                    Csv(item.Grade),
                    Csv(item.ListingCode),
                    Csv(item.FarmName),
                    item.QtyRequested.ToString("0.##", CultureInfo.InvariantCulture),
                    item.QtyConfirmed?.ToString("0.##", CultureInfo.InvariantCulture) ?? "",
                    Csv(item.Unit),
                    item.Total.ToString("0.##", CultureInfo.InvariantCulture),
                    Csv(item.Status),
                    Csv(item.StatusNote),
                    item.CanViewInvoice ? "Yes" : "No");
                sb.AppendLine();
            }

            return new(BuyerOrdersOutcome.Success, "OK", sb.ToString());
        }

        // Returns (rows, status, null) or (null, null, error). The status filter is NOT applied
        // here, so the list can count every tab first.
        private (IQueryable<OrderRow>? Rows, string? Status, string? Error) BuildFiltered(
            int businessId, BuyerOrdersQuery query)
        {
            string? status = null;
            if (!string.IsNullOrWhiteSpace(query.Status) &&
                !query.Status.Trim().Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                status = Statuses.FirstOrDefault(s => s.Equals(query.Status.Trim(), StringComparison.OrdinalIgnoreCase));
                if (status is null)
                    return (null, null, $"Unknown status '{query.Status}'. Use All, {string.Join(", ", Statuses)}.");
            }

            if (query.From is not null && query.To is not null && query.From > query.To)
                return (null, null, "'from' must be on or before 'to'.");

            var rows = BaseRows(businessId);

            if (!string.IsNullOrWhiteSpace(query.Search))
            {
                var term = query.Search.Trim();
                rows = rows.Where(r => r.OrderNumber.Contains(term)
                                    || r.CropName.Contains(term)
                                    || r.ListingCode.Contains(term)
                                    || r.FarmName.Contains(term));
            }

            // Exact farm name – the value comes from the Farm dropdown (response.farms).
            if (!string.IsNullOrWhiteSpace(query.Farm))
            {
                var farm = query.Farm.Trim();
                rows = rows.Where(r => r.FarmName == farm);
            }

            if (query.From is not null)
            {
                var fromUtc = query.From.Value.ToDateTime(TimeOnly.MinValue);
                rows = rows.Where(r => r.CreatedAt >= fromUtc);
            }

            if (query.To is not null)
            {
                var toExclusive = query.To.Value.AddDays(1).ToDateTime(TimeOnly.MinValue);
                rows = rows.Where(r => r.CreatedAt < toExclusive);
            }

            return (rows, status, null);
        }

        private static IQueryable<OrderRow> Sorted(IQueryable<OrderRow> rows) =>
            rows.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.OrderId);

        // =================================================================
        // POST /api/buyer/orders/{orderId}/cancel
        // =================================================================
        public async Task<BuyerOrdersResult<BuyerOrderDto>> CancelOrderAsync(
            int buyerUserId, int orderId, string? reason, CancellationToken ct = default)
        {
            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(BuyerOrdersOutcome.Forbidden, "Your account is not linked to a business.");

            reason = reason?.Trim();
            if (string.IsNullOrEmpty(reason))
                return new(BuyerOrdersOutcome.BadRequest, "A reason is required to cancel an order.");
            if (reason.Length > 500)
                return new(BuyerOrdersOutcome.BadRequest, "Reason must be 500 characters or fewer.");

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            var order = await db.Orders
                .FirstOrDefaultAsync(o => o.Id == orderId && o.BuyerBusinessId == businessId.Value, ct);
            if (order is null)
                return new(BuyerOrdersOutcome.NotFound, "Order not found.");

            var items = await db.OrderItems
                .Include(i => i.Listing)
                .Where(i => i.OrderId == order.Id)
                .ToListAsync(ct);

            if (items.Count == 0)
                return new(BuyerOrdersOutcome.BadRequest, "This order has no items to cancel.");

            var notPlaced = items.FirstOrDefault(i => i.Status != "Placed");
            if (notPlaced is not null)
                return new(BuyerOrdersOutcome.BadRequest,
                    $"Only orders with status Placed can be cancelled. This order is {notPlaced.Status}.");

            var now = DateTime.UtcNow;
            var restored = new List<string>();

            foreach (var item in items)
            {
                item.Status = "Cancelled";
                item.CancelType = "Buyer";

                var listing = item.Listing;
                listing.AvailableQty += item.QtyRequested;
                if (listing.Status == "SoldOut")
                    listing.Status = "Available";
                listing.UpdatedAt = now;

                restored.Add($"{item.QtyRequested:0.##} {listing.Unit} to {listing.ListingCode}");
            }

            order.Status = "Cancelled";
            order.CancelledByUserId = buyerUserId;
            order.CancelReason = reason;
            order.UpdatedAt = now;

            var summary = $"Buyer cancelled order {order.OrderNumber}. Reason: {reason}. Restored {string.Join("; ", restored)}.";
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = buyerUserId,
                Entity = AuditEntity,
                EntityId = order.Id.ToString(),
                Action = "Cancelled order",
                Summary = summary.Length > 500 ? summary[..500] : summary,
                Result = "Success"
            });

            try
            {
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                return new(BuyerOrdersOutcome.Conflict,
                    "This order or its listing was changed by someone else. Please refresh and try again.");
            }

            var row = await BaseRows(businessId.Value).FirstAsync(r => r.OrderId == order.Id, ct);
            return new(BuyerOrdersOutcome.Success, "Order cancelled.", ToDto(row));
        }

        // =================================================================
        // GET /api/buyer/orders/{orderId}
        // =================================================================
        public async Task<BuyerOrdersResult<BuyerOrderDetailsDto>> GetOrderDetailsAsync(
            int buyerUserId, int orderId, CancellationToken ct = default)
        {
            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(BuyerOrdersOutcome.Forbidden, "Your account is not linked to a business.");

            var order = await db.Orders
                .AsNoTracking()
                .FirstOrDefaultAsync(o => o.Id == orderId && o.BuyerBusinessId == businessId.Value, ct);
            if (order is null)
                return new(BuyerOrdersOutcome.NotFound, "Order not found.");

            var items = await (
                from i in db.OrderItems
                join l in db.Listings on i.ListingId equals l.Id
                join c in db.Crops on l.CropId equals c.Id
                join f in db.FarmerProfiles on l.FarmerId equals f.UserId
                join u in db.Users on f.UserId equals u.Id
                where i.OrderId == order.Id
                orderby i.Id
                select new
                {
                    Item = new OrderItemDetailDto(
                        i.Id, c.Name, l.Grade, l.Unit, i.UnitPrice,
                        i.QtyRequested, i.QtyConfirmed, i.QtyDispatched,
                        i.QtyAccepted, i.QtyRejected, i.RejectReason, i.VehicleInfo, i.Status),
                    Farm = new OrderFarmDto(f.FarmName, u.FullName, f.District, u.Phone),
                    i.ConfirmedAt,
                    i.DispatchedAt,
                    i.DeliveredAt
                }).ToListAsync(ct);

            var invoice = await db.Invoices
                .AsNoTracking()
                .Where(inv => inv.OrderId == order.Id)
                .Select(inv => new InvoiceSummaryDto(inv.InvoiceNumber, inv.Amount, inv.Status, inv.DueDate))
                .FirstOrDefaultAsync(ct);

            var timeline = new OrderTimelineDto(
                order.CreatedAt,
                items.Min(x => x.ConfirmedAt),
                items.Min(x => x.DispatchedAt),
                items.Max(x => x.DeliveredAt));

            var dto = new BuyerOrderDetailsDto(
                order.Id,
                order.OrderNumber,
                order.Status,
                order.TotalAmount,
                items.FirstOrDefault()?.Farm,
                items.Select(x => x.Item).ToList(),
                order.DeliveryDate,
                order.DeliveryAddress,
                items.Select(x => x.Item.VehicleInfo).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v)),
                timeline,
                invoice,
                CanCheckDelivery: invoice is null && items.Any(x => x.Item.Status == "Dispatched"));

            return new(BuyerOrdersOutcome.Success, "OK", dto);
        }

        // =================================================================
        // POST /api/buyer/orders/{orderId}/delivery-check
        // =================================================================
        public async Task<BuyerOrdersResult<DeliveryCheckResultDto>> DeliveryCheckAsync(
            int buyerUserId, int orderId, DeliveryCheckRequest? req, CancellationToken ct = default)
        {
            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(BuyerOrdersOutcome.Forbidden, "Your account is not linked to a business.");

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            var order = await db.Orders
                .FirstOrDefaultAsync(o => o.Id == orderId && o.BuyerBusinessId == businessId.Value, ct);
            if (order is null)
                return new(BuyerOrdersOutcome.NotFound, "Order not found.");

            // ---- a second check on the same order ----
            if (order.Status == "Delivered" || await db.Invoices.AnyAsync(inv => inv.OrderId == order.Id, ct))
                return new(BuyerOrdersOutcome.Conflict, "The delivery for this order has already been checked.");

            // ---- request shape ----
            var lines = req?.Items;
            if (lines is null || lines.Count == 0)
                return new(BuyerOrdersOutcome.BadRequest, "Add at least one item to the delivery check.");
            if (lines.Select(l => l.OrderItemId).Distinct().Count() != lines.Count)
                return new(BuyerOrdersOutcome.BadRequest, "Each order item can appear only once.");

            var items = await db.OrderItems
                .Include(i => i.Listing)
                .Where(i => i.OrderId == order.Id)
                .ToListAsync(ct);
            var byId = items.ToDictionary(i => i.Id);

            // ---- rules per line ----
            foreach (var line in lines)
            {
                if (!byId.TryGetValue(line.OrderItemId, out var item))
                    return new(BuyerOrdersOutcome.BadRequest, $"Order item {line.OrderItemId} is not part of this order.");

                if (item.Status != "Dispatched")
                    return new(BuyerOrdersOutcome.BadRequest,
                        $"Order item {item.Id} is {item.Status}. Only dispatched items can be checked.");

                if (line.QtyAccepted < 0 || line.QtyRejected < 0)
                    return new(BuyerOrdersOutcome.BadRequest, "Quantities cannot be negative.");

                if (decimal.Round(line.QtyAccepted, 2) != line.QtyAccepted ||
                    decimal.Round(line.QtyRejected, 2) != line.QtyRejected)
                    return new(BuyerOrdersOutcome.BadRequest, "Quantities can have at most 2 decimal places.");

                var dispatched = item.QtyDispatched ?? 0;
                if (line.QtyAccepted + line.QtyRejected != dispatched)
                    return new(BuyerOrdersOutcome.BadRequest,
                        $"Order item {item.Id}: accepted + rejected must equal the dispatched quantity ({dispatched:0.##} {item.Listing.Unit}).");

                line.RejectReason = line.RejectReason?.Trim();
                if (line.QtyRejected > 0 && string.IsNullOrEmpty(line.RejectReason))
                    return new(BuyerOrdersOutcome.BadRequest, $"Order item {item.Id}: a reject reason is required when goods are rejected.");
                if (line.RejectReason?.Length > 300)
                    return new(BuyerOrdersOutcome.BadRequest, "Reject reason must be 300 characters or fewer.");
            }

            // One invoice per order, so every dispatched item must be checked together.
            var missing = items.FirstOrDefault(i => i.Status == "Dispatched" && !lines.Any(l => l.OrderItemId == i.Id));
            if (missing is not null)
                return new(BuyerOrdersOutcome.BadRequest, $"Order item {missing.Id} is dispatched but missing from the delivery check.");

            // ---- save the check (rejected goods are NOT returned to the listing) ----
            var now = DateTime.UtcNow;
            decimal amount = 0;
            var summaryParts = new List<string>();

            foreach (var line in lines)
            {
                var item = byId[line.OrderItemId];
                item.QtyAccepted = line.QtyAccepted;
                item.QtyRejected = line.QtyRejected;
                item.RejectReason = line.QtyRejected > 0 ? line.RejectReason : null;
                item.Status = "Delivered";
                item.DeliveredAt = now;

                amount += line.QtyAccepted * item.UnitPrice;

                var part = $"#{item.Id} accepted {line.QtyAccepted:0.##}, rejected {line.QtyRejected:0.##} {item.Listing.Unit}";
                if (line.QtyRejected > 0) part += $" ({line.RejectReason})";
                if (!string.IsNullOrWhiteSpace(line.Note)) part += $", note: {line.Note.Trim()}";
                summaryParts.Add(part);
            }

            order.Status = "Delivered";
            order.UpdatedAt = now;

            var invoice = new Invoice
            {
                InvoiceNumber = await NextInvoiceNumberAsync(ct),
                OrderId = order.Id,
                Amount = decimal.Round(amount, 2),
                Status = "Unpaid",
                IssuedAt = now,
                DueDate = DateOnly.FromDateTime(now).AddDays(14)
            };
            db.Invoices.Add(invoice);

            var summary = $"Delivery checked for order {order.OrderNumber}: {string.Join("; ", summaryParts)}. " +
                          $"Invoice {invoice.InvoiceNumber} for {invoice.Amount:0.##} RWF.";
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = buyerUserId,
                Entity = AuditEntity,
                EntityId = order.Id.ToString(),
                Action = "Delivery checked",
                Summary = summary.Length > 500 ? summary[..500] : summary,
                Result = "Success"
            });

            try
            {
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                // UX_i_order (same order checked twice at once) or UX_i_number (invoice number race)
                return new(BuyerOrdersOutcome.Conflict,
                    "This delivery was checked at the same time by another request. Please refresh and try again.");
            }

            return new(BuyerOrdersOutcome.Success, "Delivery checked.",
                new DeliveryCheckResultDto(invoice.InvoiceNumber, invoice.Amount, invoice.DueDate));
        }

        // INV-0001 style: next number above the highest numeric INV-#### (non-numeric ones are ignored).
        private async Task<string> NextInvoiceNumberAsync(CancellationToken ct)
        {
            var numbers = await db.Invoices
                .Where(i => i.InvoiceNumber.StartsWith("INV-"))
                .Select(i => i.InvoiceNumber)
                .ToListAsync(ct);

            var max = numbers
                .Select(n => int.TryParse(n.AsSpan(4), NumberStyles.None, CultureInfo.InvariantCulture, out var v) ? v : 0)
                .DefaultIfEmpty(0)
                .Max();

            return $"INV-{max + 1:D4}";
        }

        // =================================================================
        // Helpers
        // =================================================================
        private async Task<int?> GetBusinessIdAsync(int userId, CancellationToken ct) =>
            await db.Users
                .Where(u => u.Id == userId)
                .Select(u => u.BuyerBusinessId)
                .FirstOrDefaultAsync(ct);

        // One row per order item (orders currently hold a single item each).
        private IQueryable<OrderRow> BaseRows(int businessId) =>
            from i in db.OrderItems
            join o in db.Orders on i.OrderId equals o.Id
            join l in db.Listings on i.ListingId equals l.Id
            join c in db.Crops on l.CropId equals c.Id
            join f in db.FarmerProfiles on l.FarmerId equals f.UserId
            where o.BuyerBusinessId == businessId
            select new OrderRow
            {
                OrderId = o.Id,
                OrderNumber = o.OrderNumber,
                CreatedAt = o.CreatedAt,
                CropName = c.Name,
                Grade = l.Grade,
                ListingCode = l.ListingCode,
                FarmName = f.FarmName,
                QtyRequested = i.QtyRequested,
                QtyConfirmed = i.QtyConfirmed,
                Unit = l.Unit,
                Total = o.TotalAmount,
                Status = i.Status,
                CancelType = i.CancelType,
                CancelReason = o.CancelReason,
                HasInvoice = db.Invoices.Any(inv => inv.OrderId == o.Id)
            };

        private static BuyerOrderDto ToDto(OrderRow r) => new(
            r.OrderId,
            r.OrderNumber,
            r.CreatedAt,
            r.CropName,
            r.Grade,
            r.ListingCode,
            r.FarmName,
            r.QtyRequested,
            r.QtyConfirmed,
            r.Unit,
            r.Total,
            r.Status,
            StatusNote(r),
            CanCancel: r.Status == "Placed",
            CanCheckDelivery: r.Status == "Dispatched",
            CanViewInvoice: r.HasInvoice);

        private static string StatusNote(OrderRow r) => r.Status switch
        {
            "Reserved" => "Reserved – waiting for harvest",
            "Placed" => "Waiting for the farm to confirm",
            "Confirmed" when r.QtyConfirmed is not null && r.QtyConfirmed < r.QtyRequested =>
                $"Farm confirmed {r.QtyConfirmed:0.##} of {r.QtyRequested:0.##} {r.Unit}",
            "Confirmed" => "Farm confirmed – preparing dispatch",
            "Dispatched" => "On the way – check the delivery on arrival",
            "Delivered" => r.HasInvoice ? "Delivered – invoice issued" : "Delivered",
            "Cancelled" => CancelledNote(r),
            _ => r.Status
        };

        private static string CancelledNote(OrderRow r)
        {
            var by = r.CancelType switch
            {
                "Buyer" => "Cancelled by you",
                "Farmer" => "Cancelled by the farm",
                "Admin" => "Cancelled by AgriFlow",
                "Shortfall" => "Cancelled – harvest shortfall",
                _ => "Cancelled"
            };
            if (string.IsNullOrWhiteSpace(r.CancelReason)) return by;
            var reason = r.CancelReason.Length > 80 ? r.CancelReason[..80] + "…" : r.CancelReason;
            return $"{by}: {reason}";
        }

        // RFC 4180 quoting + neutralise spreadsheet formulas (=, +, -, @ at the start of a cell).
        // Same rules as the Users & roles export.
        private static string Csv(string? value)
        {
            if (string.IsNullOrEmpty(value))
                return "";

            var v = value;
            if (v[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
                v = "'" + v;

            return v.IndexOfAny([',', '"', '\n', '\r']) >= 0
                ? $"\"{v.Replace("\"", "\"\"")}\""
                : v;
        }
    }
}
