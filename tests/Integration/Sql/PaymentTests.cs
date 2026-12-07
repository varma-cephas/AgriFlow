using System.Net;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.Invoices;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Buyers report payments with a reference; admins confirm (invoice Paid) or reject (invoice stays Unpaid)
    [Collection(SqlServerCollection.Name)]
    public class PaymentTests(SqlServerFixture fx)
    {
        private async Task<(HttpClient Farmer, HttpClient Buyer, HttpClient Admin, int OrderId, int ItemId, int InvoiceId)> DeliveredInvoiceAsync(
            decimal accepted = 10m, decimal rejected = 0m)
        {
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, accepted + rejected, price: 500m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: accepted, rejected: rejected);
            await using var db = fx.CreateDbContext();
            var invoiceId = await db.Invoices.Where(i => i.OrderId == order.OrderId).Select(i => i.Id).SingleAsync();
            return (farmer, buyer, admin, order.OrderId, order.ItemId, invoiceId);
        }

        private static async Task<PaymentDto> ReadPaymentAsync(HttpResponseMessage response) =>
            (await response.Content.ReadFromJsonAsync<PaymentDto>())!;

        [SkippableFact]
        public async Task RejectedPayment_KeepsTheInvoiceUnpaid_AndTheBuyerCanReportAgain()
        {
            fx.SkipIfNoDocker();
            var (_, buyer, admin, _, _, invoiceId) = await DeliveredInvoiceAsync();

            var first = await OrderScenario.ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(first, HttpStatusCode.OK);
            var payment = await ReadPaymentAsync(first);

            // A reason is required
            await FarmScenario.ExpectAsync(
                await admin.PostAsJsonAsync($"/api/admin/payments/{payment.Id}/reject", new RejectPaymentRequest { Reason = " " }),
                HttpStatusCode.BadRequest);

            var reject = await admin.PostAsJsonAsync($"/api/admin/payments/{payment.Id}/reject",
                new RejectPaymentRequest { Reason = "No MoMo transaction with this ID" });
            await FarmScenario.ExpectAsync(reject, HttpStatusCode.OK);
            var row = await reject.Content.ReadFromJsonAsync<AdminPaymentRowDto>();
            Assert.Equal("Rejected", row!.Status);
            Assert.Equal("No MoMo transaction with this ID", row.RejectReason);

            // Already decided
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.Conflict);

            await using (var db = fx.CreateDbContext())
                Assert.Equal("Unpaid", await db.Invoices.Where(i => i.Id == invoiceId).Select(i => i.Status).SingleAsync());

            // The same reference may be entered again once rejected (e.g. a typo was fixed elsewhere)
            await FarmScenario.ExpectAsync(await OrderScenario.ReportPaymentAsync(buyer, invoiceId, payment.Reference), HttpStatusCode.OK);
        }

        [SkippableFact]
        public async Task ReportingAPayment_ChecksTheDetails()
        {
            fx.SkipIfNoDocker();
            var (_, buyer, _, _, _, invoiceId) = await DeliveredInvoiceAsync();
            var today = DateOnly.FromDateTime(DateTime.UtcNow);

            Task<HttpResponseMessage> Report(string? method, string? reference, DateOnly? paidOn) =>
                buyer.PostAsJsonAsync($"/api/invoices/{invoiceId}/pay",
                    new PayInvoiceRequest { PaymentMethod = method, Reference = reference, PaidOn = paidOn });

            await FarmScenario.ExpectAsync(await Report("Bitcoin", "MP12345678", today), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await Report("MobileMoney", null, today), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await Report("MobileMoney", "ab", today), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await Report("MobileMoney", "MP<script>", today), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await Report("MobileMoney", "MP12345678", today.AddDays(1)), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await Report("MobileMoney", "MP12345678", today.AddYears(-1)), HttpStatusCode.BadRequest);
        }

        [SkippableFact]
        public async Task OnlyOnePendingPaymentPerInvoice_AndAReferenceCannotBeReused()
        {
            fx.SkipIfNoDocker();
            var (_, buyer, admin, _, _, invoiceId) = await DeliveredInvoiceAsync();
            var (_, _, _, _, _, otherInvoiceId) = await DeliveredInvoiceAsync();

            var reference = $"MP{Guid.NewGuid():N}"[..14];
            var first = await OrderScenario.ReportPaymentAsync(buyer, invoiceId, reference);
            await FarmScenario.ExpectAsync(first, HttpStatusCode.OK);

            // Second report on the same invoice while the first waits
            await FarmScenario.ExpectAsync(await OrderScenario.ReportPaymentAsync(buyer, invoiceId), HttpStatusCode.Conflict);

            // Same reference on another invoice, written differently (lower case, spaces)
            var spaced = string.Join(' ', reference.ToLowerInvariant().Chunk(4).Select(c => new string(c)));
            await FarmScenario.ExpectAsync(await OrderScenario.ReportPaymentAsync(buyer, otherInvoiceId, spaced), HttpStatusCode.Conflict);

            // Once confirmed the invoice cannot be paid again
            var payment = await ReadPaymentAsync(first);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await OrderScenario.ReportPaymentAsync(buyer, invoiceId), HttpStatusCode.BadRequest);
        }

        [SkippableFact]
        public async Task OnlyAdminsReviewPayments_AndOnlyTheBuyersBusinessReportsThem()
        {
            fx.SkipIfNoDocker();
            var (farmer, buyer, _, _, _, invoiceId) = await DeliveredInvoiceAsync();
            var otherBuyer = await fx.SignIn.ClientForAsync(await OrderScenario.OtherVerifiedBuyerAsync(fx));

            await FarmScenario.ExpectAsync(await OrderScenario.ReportPaymentAsync(otherBuyer, invoiceId), HttpStatusCode.Forbidden);

            var report = await OrderScenario.ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(report, HttpStatusCode.OK);
            var payment = await ReadPaymentAsync(report);

            await FarmScenario.ExpectAsync(await farmer.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.Forbidden);
            await FarmScenario.ExpectAsync(await buyer.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.Forbidden);
            await FarmScenario.ExpectAsync(await buyer.GetAsync("/api/admin/payments"), HttpStatusCode.Forbidden);
        }

        [SkippableFact]
        public async Task AdminQueue_ListsPendingPayments()
        {
            fx.SkipIfNoDocker();
            var (_, buyer, admin, _, _, invoiceId) = await DeliveredInvoiceAsync();
            var report = await OrderScenario.ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(report, HttpStatusCode.OK);
            var payment = await ReadPaymentAsync(report);

            var list = await admin.GetFromJsonAsync<AdminPaymentsResponse>("/api/admin/payments?status=Pending&pageSize=100");
            Assert.True(list!.Counts.Pending >= 1);
            var row = Assert.Single(list.Items, r => r.Id == payment.Id);
            Assert.Equal(invoiceId, row.InvoiceId);
            Assert.Equal("Pending", row.Status);

            await FarmScenario.ExpectAsync(await admin.GetAsync("/api/admin/payments?status=Lost"), HttpStatusCode.BadRequest);
        }

        [SkippableFact]
        public async Task DisputeCannotBeResolved_WhileAPaymentIsWaiting()
        {
            fx.SkipIfNoDocker();
            var (farmer, buyer, admin, _, itemId, invoiceId) = await DeliveredInvoiceAsync(accepted: 8m, rejected: 2m);
            var raise = await OrderScenario.RaiseDisputeAsync(farmer, itemId);
            await FarmScenario.ExpectAsync(raise, HttpStatusCode.Created);
            var disputeId = (await raise.Content.ReadFromJsonAsync<backend.Models.Disputes.DisputeDto>())!.Id;

            var report = await OrderScenario.ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(report, HttpStatusCode.OK);

            await FarmScenario.ExpectAsync(await OrderScenario.ResolveDisputeAsync(admin, disputeId, "FarmSide"), HttpStatusCode.BadRequest);

            // Rejecting the payment frees the dispute
            var payment = await ReadPaymentAsync(report);
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/payments/{payment.Id}/reject",
                new RejectPaymentRequest { Reason = "Amount will change after the dispute" }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await OrderScenario.ResolveDisputeAsync(admin, disputeId, "FarmSide"), HttpStatusCode.OK);
        }
    }
}
