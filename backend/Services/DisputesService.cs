using backend.Data;
using backend.Data.Entities;
using backend.Models.Disputes;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using System.Data;

namespace backend.Services
{
    public class DisputesService(AppDbContext db, IAuditLogService audit, INotificationService notifications) : IDisputesService
    {
        private const string AuditEntity = "Dispute";
        private const int StatementMaxLength = 1000;
        private static readonly string[] Outcomes = ["BuyerCheck", "FarmSide", "Split"];

        // =================================================================
        // POST /api/disputes  (Farmer, or Agent on behalf of an assigned farmer)
        // =================================================================
        public async Task<DisputesResult<DisputeDto>> RaiseAsync(
            int userId, string role, RaiseDisputeRequest? req, CancellationToken ct = default)
        {
            if (req is null || req.OrderItemId <= 0)
                return new(DisputesOutcome.BadRequest, "orderItemId is required.");

            var statement = req.FarmerStatement?.Trim();
            if (string.IsNullOrEmpty(statement))
                return new(DisputesOutcome.BadRequest, "Farmer statement is required.");
            if (statement.Length > StatementMaxLength)
                return new(DisputesOutcome.BadRequest, $"Farmer statement must be {StatementMaxLength} characters or fewer.");

            var (access, farmerId) = await ResolveFarmerAsync(userId, role, req.FarmerId, ct);
            if (access is not null)
                return new(access.Value.Outcome, access.Value.Message);

            var item = await db.OrderItems.AsNoTracking()
                .Where(oi => oi.Id == req.OrderItemId)
                .Select(oi => new
                {
                    oi.Id, oi.Status, oi.QtyRejected, oi.Listing.FarmerId, oi.Listing.Unit,
                    oi.Order.OrderNumber, oi.Listing.ListingCode, oi.OrderId, oi.Order.BuyerBusinessId
                })
                .FirstOrDefaultAsync(ct);
            if (item is null)
                return new(DisputesOutcome.NotFound, "Order item not found.");
            if (item.FarmerId != farmerId)
                return new(DisputesOutcome.Forbidden, "This order item is not from your listing.");
            if (item.Status != "Delivered")
                return new(DisputesOutcome.BadRequest, "Only delivered items can be disputed.");
            if ((item.QtyRejected ?? 0) <= 0)
                return new(DisputesOutcome.BadRequest, "Only items with a rejected quantity can be disputed.");

            // Serializable so two simultaneous requests cannot both pass the "no open dispute" check.
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var hasOpen = await db.Disputes.AnyAsync(d => d.OrderItemId == item.Id && d.Status == "Open", ct);
            if (hasOpen)
                return new(DisputesOutcome.Conflict, "This item already has an open dispute.");

            var dispute = new Dispute
            {
                OrderItemId = item.Id,
                RaisedByUserId = userId,
                FarmerStatement = statement,
                Status = "Open",
                CreatedAt = DateTime.UtcNow
            };
            db.Disputes.Add(dispute);
            await db.SaveChangesAsync(ct);

            var who = role == "Agent" ? "Agent raised dispute on behalf of farmer" : "Farmer raised dispute";
            audit.Add(userId, AuditEntity, dispute.Id.ToString(), "Raised dispute",
                $"{who} on order {item.OrderNumber}, item #{item.Id} ({item.ListingCode}): " +
                $"{item.QtyRejected:0.##} {item.Unit} rejected. Statement: {statement}",
                onBehalfOfFarmerId: role == "Agent" ? farmerId : null);

            await notifications.NotifyBusinessAsync(item.BuyerBusinessId, "DisputeRaised", $"The farm disputes your delivery check on {item.OrderNumber}",
                "Add your side of the story before an admin decides.", $"/buyer/orders/{item.OrderId}", ct);
            await notifications.NotifyAdminsAsync("DisputeRaised", $"New dispute on order {item.OrderNumber}",
                $"{item.QtyRejected:0.##} {item.Unit} rejected on {item.ListingCode}.", "/admin/orders", ct);

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(DisputesOutcome.Created, "Dispute raised.", ToDto(dispute));
        }

        // =================================================================
        // PUT /api/disputes/{id}/buyer-statement
        // =================================================================
        public async Task<DisputesResult<DisputeDto>> AddBuyerStatementAsync(
            int buyerUserId, int disputeId, BuyerStatementRequest? req, CancellationToken ct = default)
        {
            var statement = req?.Statement?.Trim();
            if (string.IsNullOrEmpty(statement))
                return new(DisputesOutcome.BadRequest, "Statement is required.");
            if (statement.Length > StatementMaxLength)
                return new(DisputesOutcome.BadRequest, $"Statement must be {StatementMaxLength} characters or fewer.");

            var businessId = await db.Users
                .Where(u => u.Id == buyerUserId)
                .Select(u => u.BuyerBusinessId)
                .FirstOrDefaultAsync(ct);
            if (businessId is null)
                return new(DisputesOutcome.Forbidden, "Your account is not linked to a business.");

            var row = await db.Disputes
                .Where(d => d.Id == disputeId)
                .Select(d => new { Dispute = d, d.OrderItem.Order.BuyerBusinessId, d.OrderItem.Order.OrderNumber })
                .FirstOrDefaultAsync(ct);
            if (row is null)
                return new(DisputesOutcome.NotFound, "Dispute not found.");
            if (row.BuyerBusinessId != businessId.Value)
                return new(DisputesOutcome.Forbidden, "This dispute is not about an order from your business.");
            if (row.Dispute.Status != "Open")
                return new(DisputesOutcome.BadRequest, "This dispute is already resolved.");

            row.Dispute.BuyerStatement = statement;

            audit.Add(buyerUserId, AuditEntity, disputeId.ToString(), "Added buyer statement",
                $"Buyer statement on dispute #{disputeId} (order {row.OrderNumber}, item #{row.Dispute.OrderItemId}): {statement}");

            await db.SaveChangesAsync(ct);

            return new(DisputesOutcome.Success, "Statement saved.", ToDto(row.Dispute));
        }

        // =================================================================
        // GET /api/farmer/disputes?farmerId=
        // =================================================================
        public async Task<DisputesResult<List<FarmerDisputableItemDto>>> GetFarmerDisputesAsync(
            int userId, string role, FarmerDisputesQuery query, CancellationToken ct = default)
        {
            var (access, farmerId) = await ResolveFarmerAsync(userId, role, query.FarmerId, ct);
            if (access is not null)
                return new(access.Value.Outcome, access.Value.Message);

            var items = await db.OrderItems.AsNoTracking()
                .Where(oi => oi.Listing.FarmerId == farmerId && oi.Status == "Delivered" && oi.QtyRejected > 0)
                .OrderByDescending(oi => oi.DeliveredAt)
                .Select(oi => new
                {
                    oi.Id, oi.OrderId, oi.Order.OrderNumber, BuyerBusiness = oi.Order.BuyerBusiness.Name,
                    CropName = oi.Listing.Crop.Name, oi.Listing.Grade, oi.Listing.Unit, oi.UnitPrice,
                    oi.QtyDispatched, oi.QtyAccepted, oi.QtyRejected, oi.RejectReason
                })
                .ToListAsync(ct);

            var latest = await LatestDisputesAsync(items.Select(i => i.Id).ToList(), ct);

            var rows = items.Select(i => new FarmerDisputableItemDto(
                i.Id, i.OrderId, i.OrderNumber, i.BuyerBusiness, i.CropName, i.Grade, i.Unit, i.UnitPrice,
                i.QtyDispatched, i.QtyAccepted, i.QtyRejected, i.RejectReason,
                latest.GetValueOrDefault(i.Id))).ToList();

            return new(DisputesOutcome.Success, "OK", rows);
        }

        // =================================================================
        // GET /api/buyer/orders/{orderId}/disputes
        // =================================================================
        public async Task<DisputesResult<List<BuyerOrderDisputeDto>>> GetBuyerOrderDisputesAsync(
            int buyerUserId, int orderId, CancellationToken ct = default)
        {
            var businessId = await db.Users
                .Where(u => u.Id == buyerUserId)
                .Select(u => u.BuyerBusinessId)
                .FirstOrDefaultAsync(ct);
            if (businessId is null)
                return new(DisputesOutcome.Forbidden, "Your account is not linked to a business.");

            var orderBusinessId = await db.Orders
                .Where(o => o.Id == orderId)
                .Select(o => (int?)o.BuyerBusinessId)
                .FirstOrDefaultAsync(ct);
            if (orderBusinessId is null)
                return new(DisputesOutcome.NotFound, "Order not found.");
            if (orderBusinessId != businessId)
                return new(DisputesOutcome.Forbidden, "This order is not from your business.");

            var items = await db.OrderItems.AsNoTracking()
                .Where(oi => oi.OrderId == orderId && db.Disputes.Any(d => d.OrderItemId == oi.Id))
                .Select(oi => new
                {
                    oi.Id, FarmName = oi.Listing.Farmer.FarmName, CropName = oi.Listing.Crop.Name,
                    oi.Listing.Grade, oi.Listing.Unit, oi.UnitPrice,
                    oi.QtyDispatched, oi.QtyAccepted, oi.QtyRejected, oi.RejectReason
                })
                .ToListAsync(ct);

            var latest = await LatestDisputesAsync(items.Select(i => i.Id).ToList(), ct);

            var rows = items
                .Where(i => latest.ContainsKey(i.Id))
                .Select(i => new BuyerOrderDisputeDto(
                    i.Id, i.FarmName, i.CropName, i.Grade, i.Unit, i.UnitPrice,
                    i.QtyDispatched, i.QtyAccepted, i.QtyRejected, i.RejectReason,
                    latest[i.Id]))
                .ToList();

            return new(DisputesOutcome.Success, "OK", rows);
        }

        // Latest dispute per order item (an item can have a resolved dispute and later a new one).
        private async Task<Dictionary<int, DisputeSummaryDto>> LatestDisputesAsync(List<int> itemIds, CancellationToken ct)
        {
            if (itemIds.Count == 0) return [];

            var disputes = await db.Disputes.AsNoTracking()
                .Where(d => itemIds.Contains(d.OrderItemId))
                .ToListAsync(ct);

            return disputes
                .GroupBy(d => d.OrderItemId)
                .ToDictionary(
                    g => g.Key,
                    g =>
                    {
                        var d = g.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).First();
                        return new DisputeSummaryDto(d.Id, d.Status, d.FarmerStatement, d.BuyerStatement,
                            d.Outcome, d.BilledQty, d.ResolutionNote, d.CreatedAt, d.ResolvedAt);
                    });
        }

        // =================================================================
        // GET /api/admin/disputes?status=
        // =================================================================
        public async Task<DisputesResult<AdminDisputesResponse>> GetAdminDisputesAsync(
            AdminDisputesQuery query, CancellationToken ct = default)
        {
            if (!TryParseStatus(query.Status, out var status))
                return new(DisputesOutcome.BadRequest, "Status must be Open, Resolved or All.");

            var rows = await (
                from d in db.Disputes.AsNoTracking()
                let oi = d.OrderItem
                let o = oi.Order
                join inv in db.Invoices.AsNoTracking() on o.Id equals inv.OrderId into invs
                from inv in invs.DefaultIfEmpty()
                select new AdminDisputeRowDto(
                    d.Id, d.Status, d.CreatedAt,
                    o.Id, o.OrderNumber, o.BuyerBusinessId, o.BuyerBusiness.Name,
                    oi.Listing.FarmerId, oi.Listing.Farmer.FarmName,
                    oi.Id, oi.Listing.ListingCode, oi.Listing.Crop.Name, oi.Listing.Unit, oi.UnitPrice,
                    oi.QtyDispatched, oi.QtyAccepted, oi.QtyRejected, oi.RejectReason,
                    d.FarmerStatement, d.BuyerStatement,
                    d.Outcome, d.BilledQty, d.ResolutionNote, d.ResolvedAt,
                    inv == null ? null : inv.Id,
                    inv == null ? null : inv.InvoiceNumber,
                    inv == null ? null : inv.Amount,
                    inv == null ? null : inv.Status))
                .ToListAsync(ct);

            var counts = new DisputeStatusCounts(
                rows.Count, rows.Count(r => r.Status == "Open"), rows.Count(r => r.Status == "Resolved"));

            // Open: oldest first (work queue). Resolved / All: newest first.
            var filtered = rows.Where(r => status is null || r.Status == status);
            filtered = status == "Open"
                ? filtered.OrderBy(r => r.CreatedAt)
                : filtered.OrderByDescending(r => r.CreatedAt);

            return new(DisputesOutcome.Success, "OK", new AdminDisputesResponse(counts, filtered.ToList()));
        }

        // =================================================================
        // POST /api/admin/disputes/{id}/resolve
        // =================================================================
        public async Task<DisputesResult<ResolveDisputeResultDto>> ResolveAsync(
            int adminUserId, int disputeId, ResolveDisputeRequest? req, CancellationToken ct = default)
        {
            var outcome = Outcomes.FirstOrDefault(o =>
                o.Equals(req?.Outcome?.Trim(), StringComparison.OrdinalIgnoreCase));
            if (outcome is null)
                return new(DisputesOutcome.BadRequest, "Outcome must be BuyerCheck, FarmSide or Split.");

            var note = req!.Note?.Trim();
            if (string.IsNullOrEmpty(note))
                return new(DisputesOutcome.BadRequest, "A resolution note is required.");
            if (note.Length > StatementMaxLength)
                return new(DisputesOutcome.BadRequest, $"Resolution note must be {StatementMaxLength} characters or fewer.");

            var row = await db.Disputes.AsNoTracking()
                .Where(d => d.Id == disputeId)
                .Select(d => new
                {
                    d.Status, d.OrderItemId, d.OrderItem.OrderId, d.OrderItem.Order.OrderNumber,
                    d.OrderItem.QtyDispatched, d.OrderItem.QtyAccepted, d.OrderItem.QtyRejected,
                    d.OrderItem.UnitPrice, d.OrderItem.Listing.Unit,
                    d.OrderItem.Listing.FarmerId, d.OrderItem.Order.BuyerBusinessId
                })
                .FirstOrDefaultAsync(ct);
            if (row is null)
                return new(DisputesOutcome.NotFound, "Dispute not found.");
            if (row.Status != "Open")
                return new(DisputesOutcome.BadRequest, "This dispute is already resolved.");

            var invoice = await db.Invoices.AsNoTracking().FirstOrDefaultAsync(i => i.OrderId == row.OrderId, ct);
            if (invoice is null)
                return new(DisputesOutcome.BadRequest, "This order has no invoice yet.");
            if (invoice.Status != "Unpaid")
                return new(DisputesOutcome.BadRequest, "The invoice is already paid, so the dispute can no longer change it.");
            if (await db.Payments.AnyAsync(p => p.InvoiceId == invoice.Id && p.Status == "Pending", ct))
                return new(DisputesOutcome.BadRequest,
                    "The buyer has reported paying this invoice. Confirm or reject that payment before resolving the dispute.");

            var accepted = row.QtyAccepted ?? 0;
            var rejected = row.QtyRejected ?? 0;
            var billedQty = outcome switch
            {
                "BuyerCheck" => accepted,
                "FarmSide" => row.QtyDispatched ?? accepted + rejected,
                _ => accepted + Math.Floor(rejected / 2)
            };

            // The invoice covers the whole order: replace only this item's line.
            // The line is currently billed at the last resolved dispute's BilledQty, or else at QtyAccepted.
            var currentLineQty = await db.Disputes
                .Where(d => d.OrderItemId == row.OrderItemId && d.Status == "Resolved" && d.BilledQty != null)
                .OrderByDescending(d => d.ResolvedAt)
                .Select(d => d.BilledQty)
                .FirstOrDefaultAsync(ct) ?? accepted;

            var oldAmount = invoice.Amount;
            var newAmount = decimal.Round(oldAmount - currentLineQty * row.UnitPrice + billedQty * row.UnitPrice, 2);
            if (newAmount < 0) newAmount = 0;

            var now = DateTime.UtcNow;

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            // Conditional updates: a second admin resolving at the same time, or a payment
            // landing in between, makes the update hit 0 rows and the transaction rolls back.
            var disputeUpdated = await db.Disputes
                .Where(d => d.Id == disputeId && d.Status == "Open")
                .ExecuteUpdateAsync(s => s
                    .SetProperty(d => d.Status, "Resolved")
                    .SetProperty(d => d.Outcome, outcome)
                    .SetProperty(d => d.BilledQty, billedQty)
                    .SetProperty(d => d.ResolutionNote, note)
                    .SetProperty(d => d.ResolvedByUserId, adminUserId)
                    .SetProperty(d => d.ResolvedAt, now), ct);
            if (disputeUpdated == 0)
                return new(DisputesOutcome.Conflict, "This dispute was just resolved by another request. Please refresh.");

            var invoiceUpdated = await db.Invoices
                .Where(i => i.Id == invoice.Id && i.Status == "Unpaid" && i.Amount == oldAmount)
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.Amount, newAmount), ct);
            if (invoiceUpdated == 0)
                return new(DisputesOutcome.Conflict, "The invoice changed while resolving. Please refresh and try again.");

            audit.Add(adminUserId, AuditEntity, disputeId.ToString(), "Resolved dispute",
                $"Dispute #{disputeId} on order {row.OrderNumber}, item #{row.OrderItemId} resolved as {outcome}: " +
                $"billed {billedQty:0.##} {row.Unit} × {row.UnitPrice:0.##} RWF. " +
                $"Invoice {invoice.InvoiceNumber}: {oldAmount:0.##} → {newAmount:0.##} RWF. Note: {note}");

            var resolvedBody = $"Billed {billedQty:0.##} {row.Unit}. Invoice {invoice.InvoiceNumber} is now {newAmount:N0} RWF. Note: {note}";
            notifications.Notify(row.FarmerId, "DisputeResolved", $"Dispute on {row.OrderNumber} resolved", resolvedBody, "/farmer/orders");
            await notifications.NotifyBusinessAsync(row.BuyerBusinessId, "DisputeResolved", $"Dispute on {row.OrderNumber} resolved",
                resolvedBody, $"/buyer/orders/{row.OrderId}", ct);

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(DisputesOutcome.Success, "Dispute resolved.",
                new ResolveDisputeResultDto(disputeId, "Resolved", outcome, billedQty, note, now,
                    invoice.Id, invoice.InvoiceNumber, oldAmount, newAmount));
        }

        // =================================================================
        // Helpers
        // =================================================================
        private static DisputeDto ToDto(Dispute d) =>
            new(d.Id, d.OrderItemId, d.Status, d.FarmerStatement, d.BuyerStatement, d.CreatedAt);

        // Farmer -> themselves. Agent -> farmerId, which must exist and be assigned to this agent.
        private async Task<((DisputesOutcome Outcome, string Message)? Error, int FarmerId)> ResolveFarmerAsync(
            int userId, string role, int? farmerId, CancellationToken ct)
        {
            if (role == "Farmer")
            {
                var hasProfile = await db.FarmerProfiles.AnyAsync(f => f.UserId == userId, ct);
                return hasProfile
                    ? (null, userId)
                    : ((DisputesOutcome.Forbidden, "Your account has no farmer profile."), 0);
            }

            if (farmerId is null)
                return ((DisputesOutcome.BadRequest, "farmerId is required for agent access."), 0);

            var farmerExists = await db.FarmerProfiles.AnyAsync(f => f.UserId == farmerId, ct);
            if (!farmerExists)
                return ((DisputesOutcome.NotFound, "Farmer not found."), 0);

            var isAssigned = await db.AgentFarmerAssignments
                .AnyAsync(a => a.AgentId == userId && a.FarmerId == farmerId, ct);
            return isAssigned
                ? (null, farmerId.Value)
                : ((DisputesOutcome.Forbidden, "Not authorized to access this farmer."), 0);
        }

        // null = All
        private static bool TryParseStatus(string? value, out string? status)
        {
            status = null;
            if (string.IsNullOrWhiteSpace(value) || value.Trim().Equals("All", StringComparison.OrdinalIgnoreCase))
                return true;
            foreach (var s in new[] { "Open", "Resolved" })
                if (value.Trim().Equals(s, StringComparison.OrdinalIgnoreCase))
                {
                    status = s;
                    return true;
                }
            return false;
        }
    }
}
