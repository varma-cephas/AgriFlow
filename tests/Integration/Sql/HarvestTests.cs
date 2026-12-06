using System.Net;
using System.Net.Http.Json;
using backend.Models.Harvest;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class HarvestTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task Harvest_FillsReservationsOldestFirst_PartlyFillsTheLast_AndCancelsTheRest()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var planting = await FarmScenario.CreateUpcomingListingAsync(farmer, expectedYield: 100m);

            // Three reservations of 30, made one after the other (oldest first)
            for (var i = 0; i < 3; i++)
                await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(buyer, planting.ListingId, 30m), HttpStatusCode.Created);

            var response = await FarmScenario.HarvestAsync(farmer, planting.BatchId, actualYield: 45m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            var result = (await response.Content.ReadFromJsonAsync<HarvestResponse>())!;
            Assert.Equal(1, result.FilledCount);
            Assert.Equal(1, result.PartlyCount);
            Assert.Equal(1, result.CancelledCount);
            Assert.Equal(0m, result.LeftToSell);

            await using var db = fx.CreateDbContext();
            var items = await db.OrderItems.AsNoTracking()
                .Where(i => i.ListingId == planting.ListingId)
                .OrderBy(i => i.ReservedAt).ThenBy(i => i.Id)
                .ToListAsync();

            Assert.Equal(3, items.Count);
            Assert.Equal(("Placed", 30m), (items[0].Status, items[0].QtyConfirmed!.Value));   // filled
            Assert.Equal(("Placed", 15m), (items[1].Status, items[1].QtyConfirmed!.Value));   // partly filled
            Assert.Equal("Cancelled", items[2].Status);                                       // nothing left
            Assert.Equal("Shortfall", items[2].CancelType);

            var listing = await db.Listings.AsNoTracking().SingleAsync(l => l.Id == planting.ListingId);
            Assert.Equal("SoldOut", listing.Status);
            Assert.Equal(0m, listing.ReservedQty);
        }
    }
}
