using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models.Farmer;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class FarmerListingAndOrderRulesTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task PublishingAHarvestedSoldOutListing_DoesNotMakeItUpcoming()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var planting = await FarmScenario.CreateUpcomingListingAsync(farmer, expectedYield: 10m);
            await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(buyer, planting.ListingId, 10m), HttpStatusCode.Created);
            await FarmScenario.ExpectAsync(await FarmScenario.HarvestAsync(farmer, planting.BatchId, 10m), HttpStatusCode.OK);

            await FarmScenario.ExpectAsync(await farmer.PostAsync($"/api/listings/{planting.ListingId}/hide", null), HttpStatusCode.OK);
            var publish = await farmer.PostAsync($"/api/listings/{planting.ListingId}/publish", null);

            await FarmScenario.ExpectAsync(publish, HttpStatusCode.OK);
            var body = await publish.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("SoldOut", body.GetProperty("status").GetString());
            Assert.False(body.GetProperty("openForReservation").GetBoolean());

            await using var db = fx.CreateDbContext();
            var listing = await db.Listings.AsNoTracking().SingleAsync(l => l.Id == planting.ListingId);
            Assert.Equal("SoldOut", listing.Status);
            Assert.False(listing.OpenForReservation);
        }

        [SkippableFact]
        public async Task FarmerCannotConfirmAReservedItem()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var planting = await FarmScenario.CreateUpcomingListingAsync(farmer, expectedYield: 30m);
            await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(buyer, planting.ListingId, 10m), HttpStatusCode.Created);

            int itemId;
            await using (var db = fx.CreateDbContext())
                itemId = await db.OrderItems.Where(i => i.ListingId == planting.ListingId).Select(i => i.Id).SingleAsync();

            var response = await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/confirm",
                new ConfirmFarmerOrderRequest { QuantityToSupply = 10m, DeliveryDate = DateTime.UtcNow.Date.AddDays(2) });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
            Assert.Contains("confirmed automatically at harvest", await response.Content.ReadAsStringAsync());

            await using (var db = fx.CreateDbContext())
                Assert.Equal("Reserved", await db.OrderItems.Where(i => i.Id == itemId).Select(i => i.Status).SingleAsync());
        }
    }
}
