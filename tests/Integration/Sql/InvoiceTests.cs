using System.Net;
using System.Net.Http.Json;
using backend.Models.Buyer;
using backend.Models.Farmer;
using backend.Models.Invoices;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class InvoiceTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task Buyer_SeesTheInvoice_ReportsAPayment_AndItIsPaidOnceAnAdminConfirms()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 10m, price: 800m);
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(buyer, listing.ListingId, 10m), HttpStatusCode.Created);

            int orderId, itemId;
            await using (var db = fx.CreateDbContext())
            {
                var item = await db.OrderItems.AsNoTracking().SingleAsync(i => i.ListingId == listing.ListingId);
                (orderId, itemId) = (item.OrderId, item.Id);
            }
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/confirm",
                new ConfirmFarmerOrderRequest { QuantityToSupply = 10m, DeliveryDate = DateTime.UtcNow.Date.AddDays(1) }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/dispatch",
                new DispatchFarmerOrderRequest()), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await buyer.PostAsJsonAsync($"/api/buyer/orders/{orderId}/delivery-check", new DeliveryCheckRequest
            {
                Items = [new DeliveryCheckItem { OrderItemId = itemId, QtyAccepted = 10m, QtyRejected = 0m }]
            }), HttpStatusCode.OK);

            int invoiceId;
            string invoiceNumber;
            await using (var db = fx.CreateDbContext())
            {
                var invoice = await db.Invoices.AsNoTracking().SingleAsync(i => i.OrderId == orderId);
                (invoiceId, invoiceNumber) = (invoice.Id, invoice.InvoiceNumber);
            }

            // The buyer's invoice list (runs the same query as the CSV export)
            var list = await buyer.GetAsync("/api/buyer/invoices?status=Unpaid");
            await FarmScenario.ExpectAsync(list, HttpStatusCode.OK);
            Assert.Contains(invoiceNumber, await list.Content.ReadAsStringAsync());

            var startedAt = DateTime.UtcNow.AddSeconds(-5);
            var report = await OrderScenario.ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(report, HttpStatusCode.OK);
            var payment = (await report.Content.ReadFromJsonAsync<PaymentDto>())!;
            Assert.Equal("Pending", payment.Status);
            Assert.Equal(8_000m, payment.Amount);

            // Reported is not paid: the invoice waits for an admin
            await using (var db = fx.CreateDbContext())
                Assert.Equal("Unpaid", await db.Invoices.Where(i => i.Id == invoiceId).Select(i => i.Status).SingleAsync());
            var details = await buyer.GetFromJsonAsync<InvoiceDetailsDto>($"/api/invoices/{invoiceId}");
            Assert.Equal("Pending", Assert.Single(details!.Payments).Status);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.OK);

            await using (var db = fx.CreateDbContext())
            {
                var invoice = await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId);
                Assert.Equal("Paid", invoice.Status);
                Assert.NotNull(invoice.PaidAt);
                Assert.Equal(payment.Reference, invoice.PaymentReference);
                Assert.Equal("Paid", await db.Orders.Where(o => o.Id == orderId).Select(o => o.Status).SingleAsync());
                Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == invoiceId.ToString() && a.Action == "Reported payment" && a.At >= startedAt));
                Assert.True(await db.AuditLogs.AnyAsync(a => a.Entity == "Payment" && a.EntityId == payment.Id.ToString() && a.Action == "Confirmed payment"));
            }

            // The receipt: numbered, confirmed date, and readable by the buyer and by admins
            var receipt = await buyer.GetFromJsonAsync<InvoiceDetailsDto>($"/api/invoices/{invoiceId}");
            var confirmed = Assert.Single(receipt!.Payments);
            Assert.Equal("Confirmed", confirmed.Status);
            Assert.Equal($"RCT-{payment.Id:00000}", confirmed.ReceiptNumber);
            Assert.NotNull(confirmed.ReviewedAt);
            await FarmScenario.ExpectAsync(await admin.GetAsync($"/api/invoices/{invoiceId}"), HttpStatusCode.OK);
        }
    }
}
