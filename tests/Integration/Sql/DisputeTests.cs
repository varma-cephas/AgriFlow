using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models.Disputes;
using backend.Models.Invoices;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class DisputeTests(SqlServerFixture fx)
    {
        private const string OtherFarmer = "farmer3@agriflow.test";   // verified farm, no agent

        private static async Task<int> DisputeIdAsync(HttpResponseMessage response)
        {
            await FarmScenario.ExpectAsync(response, HttpStatusCode.Created);
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
        }

        [SkippableFact]
        public async Task FarmerRaisesADispute_OnARejectedDelivery_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 16m, rejected: 4m);

            var disputeId = await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));

            await using var db = fx.CreateDbContext();
            var dispute = await db.Disputes.AsNoTracking().SingleAsync(d => d.Id == disputeId);
            Assert.Equal("Open", dispute.Status);
            Assert.Equal(order.ItemId, dispute.OrderItemId);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "Dispute" && a.EntityId == disputeId.ToString() && a.Action == "Raised dispute"));
        }

        [SkippableFact]
        public async Task DisputingAnItemThatIsNotDelivered_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 10m);

            await FarmScenario.ExpectAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.Disputes.AnyAsync(d => d.OrderItemId == order.ItemId));
        }

        [SkippableFact]
        public async Task ASecondOpenDisputeOnTheSameItem_Returns409()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 8m, rejected: 2m);
            await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));

            var second = await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId, "Raising it again");

            await FarmScenario.ExpectAsync(second, HttpStatusCode.Conflict);
            await using var db = fx.CreateDbContext();
            Assert.Equal(1, await db.Disputes.CountAsync(d => d.OrderItemId == order.ItemId));
        }

        [SkippableFact]
        public async Task AnotherFarmer_CannotDisputeTheItem()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var otherFarmer = await fx.SignIn.ClientForAsync(OtherFarmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 8m, rejected: 2m);

            await FarmScenario.ExpectAsync(await OrderScenario.RaiseDisputeAsync(otherFarmer, order.ItemId), HttpStatusCode.Forbidden);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.Disputes.AnyAsync(d => d.OrderItemId == order.ItemId));
        }

        [SkippableFact]
        public async Task OnlyTheOrderingBusiness_CanAddTheBuyerStatement()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var otherBuyer = await fx.SignIn.ClientForAsync(await OrderScenario.OtherVerifiedBuyerAsync(fx));
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 8m, rejected: 2m);
            var disputeId = await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));

            var other = await otherBuyer.PutAsJsonAsync($"/api/disputes/{disputeId}/buyer-statement",
                new BuyerStatementRequest { Statement = "Not my order" });
            var own = await buyer.PutAsJsonAsync($"/api/disputes/{disputeId}/buyer-statement",
                new BuyerStatementRequest { Statement = "Two crates were crushed on arrival." });

            await FarmScenario.ExpectAsync(other, HttpStatusCode.Forbidden);
            await FarmScenario.ExpectAsync(own, HttpStatusCode.OK);
            await using var db = fx.CreateDbContext();
            Assert.Equal("Two crates were crushed on arrival.",
                await db.Disputes.Where(d => d.Id == disputeId).Select(d => d.BuyerStatement).SingleAsync());
        }

        // Delivered 20 at 1000 RWF: buyer accepted 16, rejected 4 → invoice starts at 16 × 1000.
        // BuyerCheck bills the accepted 16, FarmSide all 20 dispatched, Split 16 + half of 4 = 18.
        [SkippableTheory]
        [InlineData("BuyerCheck", 16)]
        [InlineData("FarmSide", 20)]
        [InlineData("Split", 18)]
        public async Task ResolvingADispute_SetsTheInvoiceToTheBilledQuantity_WithAnAuditRow(string outcome, int billedQty)
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m, price: 1000m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 16m, rejected: 4m);
            var disputeId = await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));

            var response = await OrderScenario.ResolveDisputeAsync(admin, disputeId, outcome);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            var result = await response.Content.ReadFromJsonAsync<ResolveDisputeResultDto>();
            Assert.Equal(16_000m, result!.PreviousInvoiceAmount);
            Assert.Equal(billedQty * 1000m, result.InvoiceAmount);

            await using var db = fx.CreateDbContext();
            var dispute = await db.Disputes.AsNoTracking().SingleAsync(d => d.Id == disputeId);
            Assert.Equal("Resolved", dispute.Status);
            Assert.Equal(outcome, dispute.Outcome);
            Assert.Equal(billedQty, dispute.BilledQty);
            Assert.Equal(billedQty * 1000m, await db.Invoices.Where(i => i.OrderId == order.OrderId).Select(i => i.Amount).SingleAsync());
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "Dispute" && a.EntityId == disputeId.ToString() && a.Action == "Resolved dispute"));
        }

        [SkippableFact]
        public async Task ResolvingAfterTheInvoiceIsPaid_Returns400_AndKeepsTheAmount()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m, price: 1000m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 16m, rejected: 4m);
            var disputeId = await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));
            int invoiceId;
            await using (var db = fx.CreateDbContext())
                invoiceId = await db.Invoices.Where(i => i.OrderId == order.OrderId).Select(i => i.Id).SingleAsync();
            await FarmScenario.ExpectAsync(await buyer.PostAsJsonAsync($"/api/invoices/{invoiceId}/pay", new PayInvoiceRequest { PaymentMethod = "MTN Mobile Money" }), HttpStatusCode.OK);

            var response = await OrderScenario.ResolveDisputeAsync(admin, disputeId, "FarmSide");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using (var db = fx.CreateDbContext())
            {
                Assert.Equal(16_000m, await db.Invoices.Where(i => i.Id == invoiceId).Select(i => i.Amount).SingleAsync());
                Assert.Equal("Open", await db.Disputes.Where(d => d.Id == disputeId).Select(d => d.Status).SingleAsync());
            }
        }

        // Current behaviour is 400. The project's rules use 409 for conflicts; noted for a separate story.
        [SkippableFact]
        public async Task ResolvingAnAlreadyResolvedDispute_IsRejected_AndKeepsTheFirstOutcome()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m, price: 1000m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 16m, rejected: 4m);
            var disputeId = await DisputeIdAsync(await OrderScenario.RaiseDisputeAsync(farmer, order.ItemId));
            await FarmScenario.ExpectAsync(await OrderScenario.ResolveDisputeAsync(admin, disputeId, "BuyerCheck"), HttpStatusCode.OK);

            var again = await OrderScenario.ResolveDisputeAsync(admin, disputeId, "FarmSide");

            await FarmScenario.ExpectAsync(again, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.Equal("BuyerCheck", await db.Disputes.Where(d => d.Id == disputeId).Select(d => d.Outcome).SingleAsync());
            Assert.Equal(16_000m, await db.Invoices.Where(i => i.OrderId == order.OrderId).Select(i => i.Amount).SingleAsync());
        }
    }
}
