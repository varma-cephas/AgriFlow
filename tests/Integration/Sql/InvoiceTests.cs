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
        public async Task Buyer_SeesTheInvoice_AndCanPayIt_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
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
            var pay = await buyer.PostAsJsonAsync($"/api/invoices/{invoiceId}/pay", new PayInvoiceRequest { PaymentMethod = "MTN Mobile Money" });

            await FarmScenario.ExpectAsync(pay, HttpStatusCode.OK);
            await using (var db = fx.CreateDbContext())
            {
                var invoice = await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId);
                Assert.Equal("Paid", invoice.Status);
                Assert.NotNull(invoice.PaidAt);
                Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == invoiceId.ToString() && a.At >= startedAt && a.Result == "Success"));
            }
        }
    }
}
