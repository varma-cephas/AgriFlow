using System.Net;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class ReservationTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task ReservingAnUpcomingHarvest_CreatesAReservedOrder_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateUpcomingListingAsync(farmer, 100m, price: 800m);

            var response = await FarmScenario.ReserveAsync(buyer, listing.ListingId, 30m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Created);
            await using var db = fx.CreateDbContext();
            var item = await db.OrderItems.AsNoTracking().Include(i => i.Order).SingleAsync(i => i.ListingId == listing.ListingId);
            Assert.Equal("Reserved", item.Status);
            Assert.Equal("Reserved", item.Order.Status);
            Assert.Equal(30m, item.QtyRequested);
            Assert.Equal(30m, await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.ReservedQty).SingleAsync());
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "Order" && a.EntityId == item.OrderId.ToString() && a.Action == "Reserved upcoming supply"));
        }

        [SkippableFact]
        public async Task ReservingAnAvailableListing_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 40m);

            var response = await FarmScenario.ReserveAsync(buyer, listing.ListingId, 5m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.OrderItems.AnyAsync(i => i.ListingId == listing.ListingId));
        }

        [SkippableFact]
        public async Task ReservingBelowTheMinimumOrMoreThanUnreserved_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateUpcomingListingAsync(farmer, 50m, minOrderQty: 10m);

            await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(buyer, listing.ListingId, 5m), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await FarmScenario.ReserveAsync(buyer, listing.ListingId, 51m), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.OrderItems.AnyAsync(i => i.ListingId == listing.ListingId));
            Assert.Equal(0m, await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.ReservedQty).SingleAsync());
        }

        [SkippableFact]
        public async Task ReservingWhenReservationsAreClosed_Returns400()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateUpcomingListingAsync(farmer, 50m, openForReservation: false);

            var response = await FarmScenario.ReserveAsync(buyer, listing.ListingId, 5m);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.OrderItems.AnyAsync(i => i.ListingId == listing.ListingId));
        }
    }
}
