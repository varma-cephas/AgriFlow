using System.Net;
using System.Net.Http.Json;
using backend.Models.PlantingBatch;
using backend.Models.SeedStock;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class SeedAndPlantingTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task PlantingMoreSeedThanInStock_Returns409_AndKeepsTheStock()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var seedId = await FarmScenario.CreateSeedStockAsync(farmer, 5m);

            var response = await FarmScenario.PlantAsync(farmer, seedId, seedUsed: 6m, expectedYield: 100m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
            await using var db = fx.CreateDbContext();
            Assert.Equal(5m, await db.SeedStocks.Where(s => s.Id == seedId).Select(s => s.Quantity).SingleAsync());
            Assert.False(await db.PlantingBatches.AnyAsync(b => b.SeedStockId == seedId));
        }

        [SkippableFact]
        public async Task Planting_DeductsSeed_AndCreatesAnUpcomingListing()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var seedId = await FarmScenario.CreateSeedStockAsync(farmer, 10m);

            var response = await FarmScenario.PlantAsync(farmer, seedId, seedUsed: 4m, expectedYield: 250m, price: 1200m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Created);
            var planting = (await response.Content.ReadFromJsonAsync<RecordPlantingResponse>())!;

            await using var db = fx.CreateDbContext();
            Assert.Equal(6m, await db.SeedStocks.Where(s => s.Id == seedId).Select(s => s.Quantity).SingleAsync());

            var listing = await db.Listings.AsNoTracking().SingleAsync(l => l.Id == planting.ListingId);
            Assert.Equal("Upcoming", listing.Status);
            Assert.True(listing.OpenForReservation);
            Assert.Equal(planting.BatchId, listing.BatchId);
            Assert.Equal(250m, listing.EstimatedQty);
            Assert.Equal(1200m, listing.PricePerUnit);
        }

        [SkippableFact]
        public async Task DeletingSeedUsedByABatch_Returns409()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var seedId = await FarmScenario.CreateSeedStockAsync(farmer, 10m);
            await FarmScenario.ExpectAsync(await FarmScenario.PlantAsync(farmer, seedId, 2m, 50m), HttpStatusCode.Created);

            var response = await farmer.DeleteAsync($"/api/seed-stock/{seedId}");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
            await using var db = fx.CreateDbContext();
            Assert.True(await db.SeedStocks.AnyAsync(s => s.Id == seedId));
        }

        [SkippableFact]
        public async Task EditingAndDeletingSeedStock_SavesInTheDatabase_WithAuditRows()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var seedId = await FarmScenario.CreateSeedStockAsync(farmer, 10m);
            await using var db = fx.CreateDbContext();
            var variety = await db.SeedStocks.Where(s => s.Id == seedId).Select(s => s.Variety).SingleAsync();

            var update = await farmer.PutAsJsonAsync($"/api/seed-stock/{seedId}",
                new UpdateSeedStockRequest(null, null, variety, 7.5m, "kg", "Other supplier"));

            await FarmScenario.ExpectAsync(update, HttpStatusCode.OK);
            Assert.Equal(7.5m, await db.SeedStocks.Where(s => s.Id == seedId).Select(s => s.Quantity).SingleAsync());

            var delete = await farmer.DeleteAsync($"/api/seed-stock/{seedId}");

            await FarmScenario.ExpectAsync(delete, HttpStatusCode.NoContent);
            Assert.False(await db.SeedStocks.AnyAsync(s => s.Id == seedId));
            var actions = await db.AuditLogs.Where(a => a.Entity == "SeedStock" && a.EntityId == seedId.ToString())
                .Select(a => a.Action).ToListAsync();
            Assert.Contains("Created seed stock", actions);
            Assert.Contains("Updated seed stock", actions);
            Assert.Contains("Deleted seed stock", actions);
        }
    }
}
