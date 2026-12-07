using System.Net;
using System.Net.Http.Json;
using backend.Models.Buyer;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class BuyerOrderTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task CancellingAPlacedOrder_RestoresTheStock_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 50m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 20m);

            var response = await OrderScenario.CancelAsync(buyer, order.OrderId, "Plans changed");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using var db = fx.CreateDbContext();
            var row = await db.Orders.AsNoTracking().SingleAsync(o => o.Id == order.OrderId);
            Assert.Equal("Cancelled", row.Status);
            Assert.Equal("Plans changed", row.CancelReason);
            var item = await db.OrderItems.AsNoTracking().SingleAsync(i => i.Id == order.ItemId);
            Assert.Equal("Cancelled", item.Status);
            Assert.Equal("Buyer", item.CancelType);
            Assert.Equal(50m, await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.AvailableQty).SingleAsync());
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "Order" && a.EntityId == order.OrderId.ToString() && a.Action == "Cancelled order"));
        }

        [SkippableFact]
        public async Task CancellingTheOrderThatSoldOutAListing_MakesItAvailableAgain()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 15m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 15m);
            await using (var db = fx.CreateDbContext())
                Assert.Equal("SoldOut", await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.Status).SingleAsync());

            await FarmScenario.ExpectAsync(await OrderScenario.CancelAsync(buyer, order.OrderId, "Ordered by mistake"), HttpStatusCode.OK);

            await using (var db = fx.CreateDbContext())
            {
                var row = await db.Listings.AsNoTracking().SingleAsync(l => l.Id == listing.ListingId);
                Assert.Equal("Available", row.Status);
                Assert.Equal(15m, row.AvailableQty);
            }
        }

        [SkippableFact]
        public async Task CancellingWithoutAReason_Returns400_AndKeepsTheOrder()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 10m);

            await FarmScenario.ExpectAsync(await OrderScenario.CancelAsync(buyer, order.OrderId, null), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await OrderScenario.CancelAsync(buyer, order.OrderId, "   "), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.Equal("Placed", await db.Orders.Where(o => o.Id == order.OrderId).Select(o => o.Status).SingleAsync());
            Assert.Equal(20m, await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.AvailableQty).SingleAsync());
        }

        [SkippableFact]
        public async Task CancellingAfterTheFarmerConfirmed_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 10m);
            await OrderScenario.ConfirmAsync(farmer, order.ItemId, 10m);

            var response = await OrderScenario.CancelAsync(buyer, order.OrderId, "Too late?");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.NotEqual("Cancelled", await db.OrderItems.Where(i => i.Id == order.ItemId).Select(i => i.Status).SingleAsync());
        }

        [SkippableFact]
        public async Task AnotherBusiness_CannotViewOrCancelTheOrder()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var otherBuyer = await fx.SignIn.ClientForAsync(await OrderScenario.OtherVerifiedBuyerAsync(fx));
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 10m);

            await FarmScenario.ExpectAsync(await otherBuyer.GetAsync($"/api/buyer/orders/{order.OrderId}"), HttpStatusCode.NotFound);
            await FarmScenario.ExpectAsync(await OrderScenario.CancelAsync(otherBuyer, order.OrderId, "Not mine"), HttpStatusCode.NotFound);

            await using var db = fx.CreateDbContext();
            Assert.Equal("Placed", await db.Orders.Where(o => o.Id == order.OrderId).Select(o => o.Status).SingleAsync());
        }

        [SkippableFact]
        public async Task OrderList_ShowsOnlyTheBusinessesOwnOrders()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var otherBuyer = await fx.SignIn.ClientForAsync(await OrderScenario.OtherVerifiedBuyerAsync(fx));
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var order = await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 10m);

            var own = await buyer.GetFromJsonAsync<BuyerOrdersResponse>("/api/buyer/orders");
            var other = await otherBuyer.GetFromJsonAsync<BuyerOrdersResponse>("/api/buyer/orders");

            Assert.Contains(own!.Items, o => o.Id == order.OrderId);
            Assert.Empty(other!.Items);

            var details = await buyer.GetAsync($"/api/buyer/orders/{order.OrderId}");
            await FarmScenario.ExpectAsync(details, HttpStatusCode.OK);
            var dto = await details.Content.ReadFromJsonAsync<BuyerOrderDetailsDto>();
            Assert.Equal("Placed", dto!.Status);
        }
    }
}
