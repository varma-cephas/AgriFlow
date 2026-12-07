using backend.Data;
using backend.Data.Entities;
using backend.Models.Invoices;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;

namespace backend.Services
{
    public class InvoicesService(AppDbContext db, IAuditLogService audit, INotificationService notifications) : IInvoicesService
    {
        private const string AuditEntity = "Invoice";
        private const int PaymentMethodMaxLength = 40;
        private const string ReferenceChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        // One invoice joined with its order (no items yet).
        // A class with init properties (not a positional record) so EF Core can translate
        // .Where(...) on it to SQL after the projection.
        private sealed class InvoiceHeader
        {
            public int Id { get; init; }
            public string InvoiceNumber { get; init; } = "";
            public DateTime IssuedAt { get; init; }
            public decimal Amount { get; init; }
            public string Status { get; init; } = "";
            public DateOnly DueDate { get; init; }
            public DateTime? PaidAt { get; init; }
            public int OrderId { get; init; }
            public string OrderNumber { get; init; } = "";
            public int BuyerBusinessId { get; init; }
            public string BuyerBusiness { get; init; } = "";
            public string BuyerCity { get; init; } = "";
        }

        private sealed record ItemRow(
            int OrderId, int FarmerId, string FarmName, string CropName, string Unit, decimal? QtyAccepted, decimal? QtyRejected);

        // =================================================================
        // GET /api/buyer/invoices
        // =================================================================
        public async Task<InvoicesResult<BuyerInvoicesResponse>> GetBuyerInvoicesAsync(
            int buyerUserId, InvoicesQuery query, CancellationToken ct = default)
        {
            if (!TryParseStatus(query.Status, out var status))
                return new(InvoicesOutcome.BadRequest, "Status must be Unpaid, Paid or All.");

            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(InvoicesOutcome.Forbidden, "Your account is not linked to a business.");

            var headers = await Headers()
                .Where(h => h.BuyerBusinessId == businessId.Value)
                .ToListAsync(ct);

            var orderIds = headers.Select(h => h.OrderId).ToList();
            var items = await ItemRows(db.OrderItems.Where(oi => orderIds.Contains(oi.OrderId)))
                .ToListAsync(ct);
            var itemsByOrder = items.ToLookup(i => i.OrderId);

            var (today, weekEnd, monthStart) = Dates();

            var unpaid = headers.Where(h => h.Status == "Unpaid").ToList();
            var dueThisWeek = unpaid.Where(h => h.DueDate <= weekEnd).OrderBy(h => h.DueDate).ToList();
            var overdue = unpaid.Where(h => h.DueDate < today).ToList();
            var paidThisMonth = headers.Where(h => h.Status == "Paid" && h.PaidAt >= monthStart).ToList();

            var totals = new BuyerInvoiceTotals(
                UnpaidCount: unpaid.Count,
                UnpaidTotal: unpaid.Sum(h => h.Amount),
                DueThisWeekCount: dueThisWeek.Count,
                DueThisWeek: dueThisWeek.Sum(h => h.Amount),
                NextDueInvoiceNumber: dueThisWeek.FirstOrDefault()?.InvoiceNumber,
                NextDueDate: dueThisWeek.FirstOrDefault()?.DueDate,
                PaidThisMonthCount: paidThisMonth.Count,
                PaidThisMonth: paidThisMonth.Sum(h => h.Amount),
                OverdueCount: overdue.Count,
                OverdueTotal: overdue.Sum(h => h.Amount));

            var rows = headers
                .Where(h => status is null || h.Status == status)
                .OrderByDescending(h => h.IssuedAt)
                .Select(h =>
                {
                    var lines = itemsByOrder[h.OrderId].ToList();
                    return new BuyerInvoiceRowDto(
                        h.Id, h.InvoiceNumber, h.IssuedAt, h.OrderId, h.OrderNumber,
                        FarmName: string.Join(", ", lines.Select(l => l.FarmName).Distinct()),
                        CropName: string.Join(", ", lines.Select(l => l.CropName).Distinct()),
                        QtyAccepted: lines.Sum(l => l.QtyAccepted ?? 0),
                        QtyRejected: lines.Sum(l => l.QtyRejected ?? 0),
                        Unit: lines.FirstOrDefault()?.Unit ?? "",
                        h.Amount, h.DueDate,
                        DisplayStatus(h.Status, h.DueDate, today),
                        h.PaidAt);
                })
                .ToList();

            return new(InvoicesOutcome.Success, "OK", new BuyerInvoicesResponse(totals, Counts(headers), rows));
        }

        // =================================================================
        // GET /api/farmer/invoices
        // =================================================================
        public async Task<InvoicesResult<FarmerInvoicesResponse>> GetFarmerInvoicesAsync(
            int userId, string role, FarmerInvoicesQuery query, CancellationToken ct = default)
        {
            if (!TryParseStatus(query.Status, out var status))
                return new(InvoicesOutcome.BadRequest, "Status must be Unpaid, Paid or All.");

            var (access, farmerId) = await ResolveFarmerAsync(userId, role, query.FarmerId, ct);
            if (access is not null)
                return new(access.Value.Outcome, access.Value.Message);

            var headers = await Headers()
                .Where(h => db.OrderItems.Any(oi => oi.OrderId == h.OrderId && oi.Listing.FarmerId == farmerId))
                .ToListAsync(ct);

            var orderIds = headers.Select(h => h.OrderId).ToList();
            var items = await ItemRows(db.OrderItems.Where(oi => orderIds.Contains(oi.OrderId) && oi.Listing.FarmerId == farmerId))
                .ToListAsync(ct);
            var itemsByOrder = items.ToLookup(i => i.OrderId);

            var (today, _, monthStart) = Dates();

            var paid = headers.Where(h => h.Status == "Paid" && h.PaidAt >= monthStart).ToList();
            var waiting = headers.Where(h => h.Status == "Unpaid" && h.DueDate >= today).ToList();
            var late = headers.Where(h => h.Status == "Unpaid" && h.DueDate < today).ToList();

            var totals = new FarmerInvoiceTotals(
                PaidThisMonthCount: paid.Count,
                PaidThisMonth: paid.Sum(h => h.Amount),
                WaitingCount: waiting.Count,
                WaitingForPayment: waiting.Sum(h => h.Amount),
                OverdueCount: late.Count,
                Overdue: late.Sum(h => h.Amount));

            var rows = headers
                .Where(h => status is null || h.Status == status)
                .OrderByDescending(h => h.IssuedAt)
                .Select(h =>
                {
                    var lines = itemsByOrder[h.OrderId].ToList();
                    return new FarmerInvoiceRowDto(
                        h.Id, h.InvoiceNumber, h.IssuedAt, h.BuyerBusiness, h.BuyerCity, h.OrderId, h.OrderNumber,
                        QtyAccepted: lines.Sum(l => l.QtyAccepted ?? 0),
                        QtyRejected: lines.Sum(l => l.QtyRejected ?? 0),
                        Unit: lines.FirstOrDefault()?.Unit ?? "",
                        h.Amount, h.DueDate,
                        DisplayStatus(h.Status, h.DueDate, today),
                        h.PaidAt);
                })
                .ToList();

            return new(InvoicesOutcome.Success, "OK", new FarmerInvoicesResponse(totals, Counts(headers), rows));
        }

        // =================================================================
        // GET /api/invoices/{id}
        // =================================================================
        public async Task<InvoicesResult<InvoiceDetailsDto>> GetInvoiceDetailsAsync(
            int userId, string role, int invoiceId, CancellationToken ct = default)
        {
            var invoice = await db.Invoices.AsNoTracking().FirstOrDefaultAsync(i => i.Id == invoiceId, ct);
            if (invoice is null)
                return new(InvoicesOutcome.NotFound, "Invoice not found.");

            var order = await db.Orders.AsNoTracking()
                .Include(o => o.BuyerBusiness)
                .Include(o => o.Items).ThenInclude(oi => oi.Listing).ThenInclude(l => l.Crop)
                .Include(o => o.Items).ThenInclude(oi => oi.Listing).ThenInclude(l => l.Farmer)
                .FirstAsync(o => o.Id == invoice.OrderId, ct);

            if (!await CanViewAsync(userId, role, order, ct))
                return new(InvoicesOutcome.Forbidden, "You are not allowed to view this invoice.");

            var items = order.Items.Where(oi => oi.Status != "Cancelled").ToList();
            var first = items.FirstOrDefault() ?? order.Items.First();

            var lines = items.Select(oi => new InvoiceLineDto(
                oi.Id, oi.Listing.ListingCode, oi.Listing.Crop.Name, oi.Listing.Grade, oi.Listing.Unit,
                oi.UnitPrice, oi.QtyDispatched,
                QtyAccepted: oi.QtyAccepted ?? 0,
                QtyRejected: oi.QtyRejected ?? 0,
                oi.RejectReason,
                LineTotal: decimal.Round((oi.QtyAccepted ?? 0) * oi.UnitPrice, 2))).ToList();

            var (today, _, _) = Dates();

            var dto = new InvoiceDetailsDto(
                invoice.Id, invoice.InvoiceNumber,
                DisplayStatus(invoice.Status, invoice.DueDate, today),
                invoice.IssuedAt, invoice.DueDate, invoice.Amount,
                invoice.PaidAt, invoice.PaymentMethod, invoice.PaymentReference,
                order.Id, order.OrderNumber, order.DeliveryAddress,
                order.BuyerBusinessId, order.BuyerBusiness.Name,
                first.Listing.FarmerId, first.Listing.Farmer.FarmName,
                lines);

            return new(InvoicesOutcome.Success, "OK", dto);
        }

        // =================================================================
        // POST /api/invoices/{id}/pay  (simulated payment)
        // =================================================================
        public async Task<InvoicesResult<PayInvoiceResultDto>> PayInvoiceAsync(
            int buyerUserId, int invoiceId, PayInvoiceRequest? req, CancellationToken ct = default)
        {
            var method = req?.PaymentMethod?.Trim();
            if (string.IsNullOrEmpty(method))
                return new(InvoicesOutcome.BadRequest, "Payment method is required.");
            if (method.Length > PaymentMethodMaxLength)
                return new(InvoicesOutcome.BadRequest, $"Payment method must be {PaymentMethodMaxLength} characters or fewer.");

            var businessId = await GetBusinessIdAsync(buyerUserId, ct);
            if (businessId is null)
                return new(InvoicesOutcome.Forbidden, "Your account is not linked to a business.");

            var header = await Headers().FirstOrDefaultAsync(h => h.Id == invoiceId, ct);
            if (header is null)
                return new(InvoicesOutcome.NotFound, "Invoice not found.");
            if (header.BuyerBusinessId != businessId.Value)
                return new(InvoicesOutcome.Forbidden, "This invoice does not belong to your business.");
            if (header.Status != "Unpaid")
                return new(InvoicesOutcome.BadRequest, "Only unpaid invoices can be paid.");

            var now = DateTime.UtcNow;
            var reference = $"PAY-{now:yyyyMMdd}-{RandomNumberGenerator.GetString(ReferenceChars, 6)}";

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            // Conditional update: only one of two simultaneous pay requests can flip Unpaid -> Paid.
            var updated = await db.Invoices
                .Where(i => i.Id == invoiceId && i.Status == "Unpaid")
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.Status, "Paid")
                    .SetProperty(i => i.PaidAt, now)
                    .SetProperty(i => i.PaymentMethod, method)
                    .SetProperty(i => i.PaymentReference, reference), ct);

            if (updated == 0)
                return new(InvoicesOutcome.Conflict, "This invoice was just paid by another request. Please refresh.");

            var order = await db.Orders.FirstAsync(o => o.Id == header.OrderId, ct);
            order.Status = "Paid";
            order.UpdatedAt = now;

            var summary = $"Buyer paid invoice {header.InvoiceNumber} for order {header.OrderNumber}: " +
                          $"{header.Amount:0.##} RWF via {method} (simulated), reference {reference}.";
            audit.Add(buyerUserId, AuditEntity, invoiceId.ToString(), "Paid invoice", summary);

            var farmerIds = await db.OrderItems
                .Where(oi => oi.OrderId == header.OrderId)
                .Select(oi => oi.Listing.FarmerId)
                .Distinct()
                .ToListAsync(ct);
            foreach (var farmerId in farmerIds)
                notifications.Notify(farmerId, "InvoicePaid", $"Invoice {header.InvoiceNumber} paid",
                    $"{header.BuyerBusiness} paid {header.Amount:N0} RWF for order {header.OrderNumber} via {method}.", "/farmer/invoices");

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(InvoicesOutcome.Success, "Invoice paid.",
                new PayInvoiceResultDto(header.Id, header.InvoiceNumber, "Paid", header.Amount, now, method, reference));
        }

        // =================================================================
        // Helpers
        // =================================================================
        private IQueryable<InvoiceHeader> Headers() =>
            from i in db.Invoices.AsNoTracking()
            join o in db.Orders.AsNoTracking() on i.OrderId equals o.Id
            select new InvoiceHeader
            {
                Id = i.Id, InvoiceNumber = i.InvoiceNumber, IssuedAt = i.IssuedAt, Amount = i.Amount,
                Status = i.Status, DueDate = i.DueDate, PaidAt = i.PaidAt,
                OrderId = o.Id, OrderNumber = o.OrderNumber, BuyerBusinessId = o.BuyerBusinessId,
                BuyerBusiness = o.BuyerBusiness.Name, BuyerCity = o.BuyerBusiness.City
            };

        private static IQueryable<ItemRow> ItemRows(IQueryable<OrderItem> items) =>
            items.AsNoTracking()
                .Where(oi => oi.Status != "Cancelled")
                .Select(oi => new ItemRow(
                    oi.OrderId, oi.Listing.FarmerId, oi.Listing.Farmer.FarmName, oi.Listing.Crop.Name, oi.Listing.Unit,
                    oi.QtyAccepted, oi.QtyRejected));

        private async Task<int?> GetBusinessIdAsync(int userId, CancellationToken ct) =>
            await db.Users
                .Where(u => u.Id == userId)
                .Select(u => u.BuyerBusinessId)
                .FirstOrDefaultAsync(ct);

        // Farmer -> themselves. Agent -> farmerId, which must exist and be assigned to this agent.
        private async Task<((InvoicesOutcome Outcome, string Message)? Error, int FarmerId)> ResolveFarmerAsync(
            int userId, string role, int? farmerId, CancellationToken ct)
        {
            if (role == "Farmer")
            {
                var hasProfile = await db.FarmerProfiles.AnyAsync(f => f.UserId == userId, ct);
                return hasProfile
                    ? (null, userId)
                    : ((InvoicesOutcome.Forbidden, "Your account has no farmer profile."), 0);
            }

            if (farmerId is null)
                return ((InvoicesOutcome.BadRequest, "farmerId is required for agent access."), 0);

            var farmerExists = await db.FarmerProfiles.AnyAsync(f => f.UserId == farmerId, ct);
            if (!farmerExists)
                return ((InvoicesOutcome.NotFound, "Farmer not found."), 0);

            var isAssigned = await db.AgentFarmerAssignments
                .AnyAsync(a => a.AgentId == userId && a.FarmerId == farmerId, ct);
            return isAssigned
                ? (null, farmerId.Value)
                : ((InvoicesOutcome.Forbidden, "Not authorized to access this farmer."), 0);
        }

        private async Task<bool> CanViewAsync(int userId, string role, Order order, CancellationToken ct)
        {
            switch (role)
            {
                case "Admin":
                    return true;
                case "Buyer":
                    return await GetBusinessIdAsync(userId, ct) == order.BuyerBusinessId;
                case "Farmer":
                    return order.Items.Any(oi => oi.Listing.FarmerId == userId);
                default:
                    return false;
            }
        }

        private static InvoiceStatusCounts Counts(List<InvoiceHeader> headers) =>
            new(headers.Count, headers.Count(h => h.Status == "Unpaid"), headers.Count(h => h.Status == "Paid"));

        // null = All
        private static bool TryParseStatus(string? value, out string? status)
        {
            status = null;
            if (string.IsNullOrWhiteSpace(value) || value.Trim().Equals("All", StringComparison.OrdinalIgnoreCase))
                return true;
            foreach (var s in new[] { "Unpaid", "Paid" })
                if (value.Trim().Equals(s, StringComparison.OrdinalIgnoreCase))
                {
                    status = s;
                    return true;
                }
            return false;
        }

        private static string DisplayStatus(string status, DateOnly dueDate, DateOnly today) =>
            status == "Unpaid" && dueDate < today ? "Overdue" : status;

        private static (DateOnly Today, DateOnly WeekEnd, DateTime MonthStart) Dates()
        {
            var now = DateTime.UtcNow;
            var today = DateOnly.FromDateTime(now);
            return (today, today.AddDays(7), new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc));
        }
    }
}
