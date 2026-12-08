using backend.Data;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    // Admins check reported payments against the MoMo / bank statement and confirm or reject them
    public class AdminPaymentsService(AppDbContext db, IAuditLogService audit, INotificationService notifications)
        : IAdminPaymentsService
    {
        private const string AuditEntity = "Payment";
        private const int MaxPageSize = 100;
        private static readonly string[] Statuses = ["Pending", "Confirmed", "Rejected"];

        public async Task<AdminPaymentsResult<AdminPaymentsResponse>> GetPaymentsAsync(
            AdminPaymentsQuery query, CancellationToken ct = default)
        {
            string? status = "Pending";
            if (!string.IsNullOrWhiteSpace(query.Status))
            {
                var value = query.Status.Trim();
                status = value.Equals("All", StringComparison.OrdinalIgnoreCase)
                    ? null
                    : Statuses.FirstOrDefault(s => s.Equals(value, StringComparison.OrdinalIgnoreCase));
                if (status is null && !value.Equals("All", StringComparison.OrdinalIgnoreCase))
                    return new(AdminPaymentsOutcome.BadRequest, "Status must be Pending, Confirmed, Rejected or All.");
            }

            var page = Math.Max(1, query.Page);
            var pageSize = Math.Clamp(query.PageSize, 1, MaxPageSize);

            var counts = await db.Payments.AsNoTracking()
                .GroupBy(p => p.Status)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToListAsync(ct);
            int CountOf(string s) => counts.FirstOrDefault(c => c.Key == s)?.Count ?? 0;

            var filtered = db.Payments.AsNoTracking().Where(p => status == null || p.Status == status);
            var total = await filtered.CountAsync(ct);

            // Pending: oldest first (work queue). Others: newest first.
            var ordered = status == "Pending"
                ? filtered.OrderBy(p => p.SubmittedAt).ThenBy(p => p.Id)
                : filtered.OrderByDescending(p => p.SubmittedAt).ThenByDescending(p => p.Id);

            var ids = await ordered.Skip((page - 1) * pageSize).Take(pageSize).Select(p => p.Id).ToListAsync(ct);
            var rows = await RowsAsync(ids, ct);

            return new(AdminPaymentsOutcome.Success, "OK", new AdminPaymentsResponse(
                new AdminPaymentCounts(CountOf("Pending"), CountOf("Confirmed"), CountOf("Rejected")),
                total, page, pageSize, ids.Select(id => rows[id]).ToList()));
        }

        public async Task<AdminPaymentsResult<AdminPaymentRowDto>> ConfirmAsync(
            int adminUserId, int paymentId, CancellationToken ct = default)
        {
            var payment = await db.Payments.AsNoTracking().Include(p => p.Invoice).FirstOrDefaultAsync(p => p.Id == paymentId, ct);
            if (payment is null)
                return new(AdminPaymentsOutcome.NotFound, "Payment not found.");
            if (payment.Status != "Pending")
                return new(AdminPaymentsOutcome.Conflict, $"This payment is already {payment.Status.ToLowerInvariant()}.");

            var invoice = payment.Invoice;
            if (invoice.Status != "Unpaid")
                return new(AdminPaymentsOutcome.Conflict, "The invoice is already paid.");
            // A dispute could have changed the invoice after the buyer reported paying
            if (invoice.Amount != payment.Amount)
                return new(AdminPaymentsOutcome.Conflict,
                    $"The invoice is now {invoice.Amount:N0} RWF but the payment was for {payment.Amount:N0} RWF. Reject it so the buyer can report the right amount.");

            var now = DateTime.UtcNow;
            await using var tx = await db.Database.BeginTransactionAsync(ct);

            // Conditional updates: two admins confirming at once cannot both succeed
            var paymentUpdated = await db.Payments
                .Where(p => p.Id == paymentId && p.Status == "Pending")
                .ExecuteUpdateAsync(s => s
                    .SetProperty(p => p.Status, "Confirmed")
                    .SetProperty(p => p.ReviewedByUserId, adminUserId)
                    .SetProperty(p => p.ReviewedAt, now)
                    .SetProperty(p => p.ReceiptNumber, PaymentRules.ReceiptNumberFor(paymentId)), ct);
            var invoiceUpdated = await db.Invoices
                .Where(i => i.Id == invoice.Id && i.Status == "Unpaid" && i.Amount == payment.Amount)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.Status, "Paid")
                    .SetProperty(i => i.PaidAt, payment.PaidOn.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc))
                    .SetProperty(i => i.PaymentMethod, PaymentRules.Label(payment.Method))
                    .SetProperty(i => i.PaymentReference, payment.Reference), ct);
            if (paymentUpdated == 0 || invoiceUpdated == 0)
            {
                await tx.RollbackAsync(ct);
                return new(AdminPaymentsOutcome.Conflict, "The payment or invoice changed while confirming. Please refresh.");
            }

            var order = await db.Orders.Include(o => o.BuyerBusiness).FirstAsync(o => o.Id == invoice.OrderId, ct);
            order.Status = "Paid";
            order.UpdatedAt = now;

            var methodLabel = PaymentRules.Label(payment.Method);
            audit.Add(adminUserId, AuditEntity, paymentId.ToString(), "Confirmed payment",
                $"Confirmed {payment.Amount:0.##} RWF by {methodLabel}, reference {payment.Reference}, for invoice " +
                $"{invoice.InvoiceNumber} (order {order.OrderNumber}). Invoice marked paid, receipt {PaymentRules.ReceiptNumberFor(paymentId)}.");

            var farmerIds = await db.OrderItems.Where(oi => oi.OrderId == order.Id)
                .Select(oi => oi.Listing.FarmerId).Distinct().ToListAsync(ct);
            foreach (var farmerId in farmerIds)
                notifications.Notify(farmerId, "InvoicePaid", $"Invoice {invoice.InvoiceNumber} paid",
                    $"{order.BuyerBusiness.Name} paid {payment.Amount:N0} RWF by {methodLabel} (reference {payment.Reference}).",
                    "/farmer/invoices");
            await notifications.NotifyBusinessAsync(order.BuyerBusinessId, "PaymentConfirmed", $"Payment for {invoice.InvoiceNumber} confirmed",
                $"{payment.Amount:N0} RWF, reference {payment.Reference}. Receipt {PaymentRules.ReceiptNumberFor(paymentId)} is ready.",
                $"/buyer/invoices/{invoice.Id}/receipt", ct);

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(AdminPaymentsOutcome.Success, "Payment confirmed. The invoice is now paid.", (await RowsAsync([paymentId], ct))[paymentId]);
        }

        public async Task<AdminPaymentsResult<AdminPaymentRowDto>> RejectAsync(
            int adminUserId, int paymentId, string? reason, CancellationToken ct = default)
        {
            var trimmed = reason?.Trim();
            if (string.IsNullOrEmpty(trimmed))
                return new(AdminPaymentsOutcome.BadRequest, "A reason is required to reject a payment.");
            if (trimmed.Length > PaymentRules.RejectReasonMaxLength)
                return new(AdminPaymentsOutcome.BadRequest, $"The reason must be {PaymentRules.RejectReasonMaxLength} characters or fewer.");

            var payment = await db.Payments.AsNoTracking().Include(p => p.Invoice).FirstOrDefaultAsync(p => p.Id == paymentId, ct);
            if (payment is null)
                return new(AdminPaymentsOutcome.NotFound, "Payment not found.");
            if (payment.Status != "Pending")
                return new(AdminPaymentsOutcome.Conflict, $"This payment is already {payment.Status.ToLowerInvariant()}.");

            var orderInfo = await db.Orders.AsNoTracking()
                .Where(o => o.Id == payment.Invoice.OrderId)
                .Select(o => new { o.OrderNumber, o.BuyerBusinessId })
                .FirstAsync(ct);

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            // Conditional update: a payment another admin just confirmed is not overwritten
            var updated = await db.Payments
                .Where(p => p.Id == paymentId && p.Status == "Pending")
                .ExecuteUpdateAsync(s => s
                    .SetProperty(p => p.Status, "Rejected")
                    .SetProperty(p => p.ReviewedByUserId, adminUserId)
                    .SetProperty(p => p.ReviewedAt, DateTime.UtcNow)
                    .SetProperty(p => p.RejectReason, trimmed), ct);
            if (updated == 0)
            {
                await tx.RollbackAsync(ct);
                return new(AdminPaymentsOutcome.Conflict, "The payment changed while rejecting. Please refresh.");
            }

            audit.Add(adminUserId, AuditEntity, paymentId.ToString(), "Rejected payment",
                $"Rejected {payment.Amount:0.##} RWF by {PaymentRules.Label(payment.Method)}, reference {payment.Reference}, " +
                $"for invoice {payment.Invoice.InvoiceNumber} (order {orderInfo.OrderNumber}). Reason: {trimmed}");
            await notifications.NotifyBusinessAsync(orderInfo.BuyerBusinessId, "PaymentRejected",
                $"Payment for {payment.Invoice.InvoiceNumber} not confirmed",
                $"Reference {payment.Reference}. Reason: {trimmed}. The invoice is still unpaid; report the payment again with the right details.",
                "/buyer/invoices", ct);

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(AdminPaymentsOutcome.Success, "Payment rejected. The buyer has been told.", (await RowsAsync([paymentId], ct))[paymentId]);
        }

        private async Task<Dictionary<int, AdminPaymentRowDto>> RowsAsync(List<int> ids, CancellationToken ct)
        {
            var rows = await db.Payments.AsNoTracking()
                .Where(p => ids.Contains(p.Id))
                .Select(p => new AdminPaymentRowDto(
                    p.Id,
                    p.InvoiceId,
                    p.Invoice.InvoiceNumber,
                    p.Invoice.Amount,
                    p.Amount,
                    p.Invoice.Status,
                    p.Invoice.OrderId,
                    db.Orders.Where(o => o.Id == p.Invoice.OrderId).Select(o => o.OrderNumber).First(),
                    db.Orders.Where(o => o.Id == p.Invoice.OrderId).Select(o => o.BuyerBusiness.Name).First(),
                    db.OrderItems.Where(oi => oi.OrderId == p.Invoice.OrderId).Select(oi => oi.Listing.Farmer.FarmName).FirstOrDefault() ?? "",
                    p.Method,
                    p.Reference,
                    p.PaidOn,
                    p.Status,
                    db.Users.Where(u => u.Id == p.SubmittedByUserId).Select(u => u.FullName).First(),
                    p.SubmittedAt,
                    db.Users.Where(u => u.Id == p.ReviewedByUserId).Select(u => u.FullName).FirstOrDefault(),
                    p.ReviewedAt,
                    p.RejectReason,
                    p.ReceiptNumber))
                .ToListAsync(ct);
            return rows.ToDictionary(r => r.Id);
        }
    }
}
