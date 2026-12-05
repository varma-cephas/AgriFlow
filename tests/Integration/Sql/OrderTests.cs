using System.Net;
using System.Net.Http.Json;
using backend.Models.Buyer;
using backend.Models.Farmer;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class OrderTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task UnverifiedBuyer_CannotReserveOrOrder()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var pendingBuyer = await fx.SignIn.ClientForAsync(FarmScenario.PendingBuyer);
            var upcoming = await FarmScenario.CreateUpcomingListingAsync(farmer, 50m);
            var available = await FarmScenario.CreateAvailableListingAsync(farmer, 50m);

            await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(pendingBuyer, upcoming.ListingId, 5m), HttpStatusCode.Forbidden);
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(pendingBuyer, available.ListingId, 5m), HttpStatusCode.Forbidden);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.OrderItems.AnyAsync(i => i.ListingId == upcoming.ListingId || i.ListingId == available.ListingId));
        }

        [SkippableFact]
        public async Task OrderingMoreThanAvailable_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 20m);

            var response = await FarmScenario.OrderAsync(buyer, listing.ListingId, 21m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.Equal(20m, await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.AvailableQty).SingleAsync());
        }

        [SkippableFact]
        public async Task TwoParallelOrdersForTheLastUnits_OnlyOneSucceeds()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyerA = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var buyerB = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 10m);

            var responses = await Task.WhenAll(
                FarmScenario.OrderAsync(buyerA, listing.ListingId, 10m),
                FarmScenario.OrderAsync(buyerB, listing.ListingId, 10m));

            var codes = responses.Select(r => r.StatusCode).ToList();
            Assert.Single(codes, HttpStatusCode.Created);
            // The loser gets 409 when both pass the first check at the same time. If the winner has already
            // committed when the second request reads the listing, the up-front check answers 400 instead.
            var loser = codes.Single(c => c != HttpStatusCode.Created);
            Assert.True(loser is HttpStatusCode.Conflict or HttpStatusCode.BadRequest, $"Unexpected status {(int)loser}.");

            await using var db = fx.CreateDbContext();
            var row = await db.Listings.AsNoTracking().SingleAsync(l => l.Id == listing.ListingId);
            Assert.Equal(0m, row.AvailableQty);
            Assert.Equal("SoldOut", row.Status);
            Assert.Equal(1, await db.OrderItems.CountAsync(i => i.ListingId == listing.ListingId));
        }

        [SkippableFact]
        public async Task DeliveryCheck_CreatesInvoiceForAcceptedQuantityTimesUnitPrice()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m, price: 1500m);
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(buyer, listing.ListingId, 20m), HttpStatusCode.Created);

            int orderId, itemId;
            await using (var db = fx.CreateDbContext())
            {
                var item = await db.OrderItems.AsNoTracking().SingleAsync(i => i.ListingId == listing.ListingId);
                (orderId, itemId) = (item.OrderId, item.Id);
            }

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/confirm",
                new ConfirmFarmerOrderRequest { QuantityToSupply = 20m, DeliveryDate = DateTime.UtcNow.Date.AddDays(2) }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/dispatch",
                new DispatchFarmerOrderRequest { VehicleInfo = "RAD 123 A" }), HttpStatusCode.OK);

            var check = await buyer.PostAsJsonAsync($"/api/buyer/orders/{orderId}/delivery-check", new DeliveryCheckRequest
            {
                Items = [new DeliveryCheckItem { OrderItemId = itemId, QtyAccepted = 18m, QtyRejected = 2m, RejectReason = "Bruised" }]
            });

            await FarmScenario.ExpectAsync(check, HttpStatusCode.OK);
            await using (var db = fx.CreateDbContext())
            {
                var invoice = await db.Invoices.AsNoTracking().SingleAsync(i => i.OrderId == orderId);
                Assert.Equal(18m * 1500m, invoice.Amount);
                Assert.Equal("Unpaid", invoice.Status);

                var item = await db.OrderItems.AsNoTracking().SingleAsync(i => i.Id == itemId);
                Assert.Equal("Delivered", item.Status);
                Assert.Equal(18m, item.QtyAccepted);
            }
        }
    }
}
