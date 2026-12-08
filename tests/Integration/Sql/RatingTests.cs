using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Data.Entities;
using backend.Models.Ratings;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Buyers rate farms after a checked delivery; farms report unfair comments; admins keep or hide them
    [Collection(SqlServerCollection.Name)]
    public class RatingTests(SqlServerFixture fx)
    {
        private static string RateUrl(int orderId, int farmerId) => $"/api/ratings/orders/{orderId}/farms/{farmerId}";

        private async Task<int> SeedFarmerIdAsync()
        {
            await using var db = fx.CreateDbContext();
            return await db.Users.Where(u => u.Email == FarmScenario.Farmer).Select(u => u.Id).SingleAsync();
        }

        [SkippableFact]
        public async Task Buyer_CanRateTheFarm_OnlyAfterCheckingTheDelivery()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var farmerId = await SeedFarmerIdAsync();

            // Not delivered yet
            var pendingListing = await FarmScenario.CreateAvailableListingAsync(farmer, 5m, price: 400m);
            var pending = await OrderScenario.PlaceAsync(fx, buyer, pendingListing.ListingId, 5m);
            var farms = await buyer.GetFromJsonAsync<List<RateableFarmDto>>($"/api/ratings/orders/{pending.OrderId}");
            Assert.False(Assert.Single(farms!).CanRate);
            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(pending.OrderId, farmerId),
                new RateFarmRequest { Stars = 5 }), HttpStatusCode.Conflict);

            // Delivered and checked
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 6m, price: 400m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, accepted: 6m, rejected: 0m);

            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId),
                new RateFarmRequest { Stars = 0 }), HttpStatusCode.BadRequest);

            var rated = await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId), new RateFarmRequest { Stars = 4, Comment = "  Well graded. " });
            await FarmScenario.ExpectAsync(rated, HttpStatusCode.OK);
            var farm = (await rated.Content.ReadFromJsonAsync<RateableFarmDto>())!;
            Assert.Equal(4, farm.Rating!.Stars);
            Assert.Equal("Well graded.", farm.Rating.Comment);
            Assert.True(farm.CanRate);     // still inside the 7-day change window

            // Changing it keeps one rating
            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId),
                new RateFarmRequest { Stars = 5 }), HttpStatusCode.OK);

            var mine = await farmer.GetFromJsonAsync<FarmRatingsDto>("/api/ratings/farm");
            var item = Assert.Single(mine!.Items, i => i.Id == farm.Rating.Id);
            Assert.Equal(5, item.Stars);
            Assert.Null(item.Comment);

            await using var db = fx.CreateDbContext();
            Assert.Equal(1, await db.FarmRatings.CountAsync(r => r.OrderId == order.OrderId));
            Assert.True(await db.Notifications.AnyAsync(n => n.UserId == farmerId && n.Type == "FarmRated"));
        }

        [SkippableFact]
        public async Task Ratings_CloseAfterTheirWindows()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var farmerId = await SeedFarmerIdAsync();

            // More than 30 days after delivery: too late to rate
            var lateListing = await FarmScenario.CreateAvailableListingAsync(farmer, 3m, price: 400m);
            var late = await OrderScenario.DeliveredAsync(fx, farmer, buyer, lateListing.ListingId, 3m, 0m);
            await using (var db = fx.CreateDbContext())
                await db.OrderItems.Where(i => i.Id == late.ItemId)
                    .ExecuteUpdateAsync(s => s.SetProperty(i => i.DeliveredAt, DateTime.UtcNow.AddDays(-31)));
            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(late.OrderId, farmerId),
                new RateFarmRequest { Stars = 3 }), HttpStatusCode.Conflict);

            // More than 7 days after rating: it can no longer be changed
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 3m, price: 400m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, 3m, 0m);
            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId),
                new RateFarmRequest { Stars = 3 }), HttpStatusCode.OK);
            await using (var db = fx.CreateDbContext())
                await db.FarmRatings.Where(r => r.OrderId == order.OrderId)
                    .ExecuteUpdateAsync(s => s.SetProperty(r => r.CreatedAt, DateTime.UtcNow.AddDays(-8)));
            await FarmScenario.ExpectAsync(await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId),
                new RateFarmRequest { Stars = 1 }), HttpStatusCode.Conflict);
        }

        [SkippableFact]
        public async Task AFarmsAverage_IsShownToBuyers_OnlyFromThreeRatings()
        {
            fx.SkipIfNoDocker();
            var seededFarmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);

            // Three real orders to hang the ratings on (a rating needs an order); the ratings themselves
            // go straight into the database for a new farm, so other tests' ratings don't count
            var listing = await FarmScenario.CreateAvailableListingAsync(seededFarmer, 3m, price: 400m);
            var orders = new List<int>();
            for (var i = 0; i < 3; i++)
                orders.Add((await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 1m)).OrderId);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");

            await AddRatingAsync(orders[0], farmerId, 5);
            await AddRatingAsync(orders[1], farmerId, 4);

            var farm = await ClientForUserAsync(farmerId);
            var two = await farm.GetFromJsonAsync<FarmRatingsDto>("/api/ratings/farm");
            Assert.Equal(2, two!.Count);
            Assert.False(two.ShownToBuyers);

            await AddRatingAsync(orders[2], farmerId, 3);

            var three = await farm.GetFromJsonAsync<FarmRatingsDto>("/api/ratings/farm");
            Assert.True(three!.ShownToBuyers);
            Assert.Equal(4.0m, three.Average);
        }

        [SkippableFact]
        public async Task AReportedComment_CanBeHiddenByAnAdmin_TheStarsStillCount()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await SeedFarmerIdAsync();
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 4m, price: 400m);
            var order = await OrderScenario.DeliveredAsync(fx, farmer, buyer, listing.ListingId, 4m, 0m);

            var rated = await buyer.PutAsJsonAsync(RateUrl(order.OrderId, farmerId), new RateFarmRequest { Stars = 1, Comment = "Rude driver, rotten crates." });
            var ratingId = (await rated.Content.ReadFromJsonAsync<RateableFarmDto>())!.Rating!.Id;

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/ratings/{ratingId}/report",
                new ReportRatingRequest { Reason = "The buyer accepted every crate at delivery." }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/ratings/{ratingId}/report",
                new ReportRatingRequest { Reason = "Again please." }), HttpStatusCode.Conflict);

            var reports = await admin.GetFromJsonAsync<AdminRatingReportListResponse>("/api/admin/rating-reports?status=Open");
            Assert.Contains(reports!.Items, r => r.Id == ratingId);

            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/rating-reports/{ratingId}/keep",
                new ReviewRatingReportRequest()), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/rating-reports/{ratingId}/hide",
                new ReviewRatingReportRequest()), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var rating = await db.FarmRatings.AsNoTracking().SingleAsync(r => r.Id == ratingId);
            Assert.True(rating.CommentHidden);
            Assert.Equal("Hidden", rating.ReportStatus);
            Assert.Equal(1, rating.Stars);
            Assert.True(await db.Notifications.AnyAsync(n => n.UserId == farmerId && n.Type == "RatingReportReviewed"));
        }

        private async Task AddRatingAsync(int orderId, int farmerId, byte stars)
        {
            await using var db = fx.CreateDbContext();
            var order = await db.Orders.Where(o => o.Id == orderId).Select(o => new { o.BuyerBusinessId, o.PlacedByUserId }).SingleAsync();
            db.FarmRatings.Add(new FarmRating
            {
                OrderId = orderId, FarmerId = farmerId, BuyerBusinessId = order.BuyerBusinessId,
                RatedByUserId = order.PlacedByUserId, Stars = stars
            });
            await db.SaveChangesAsync();
        }

        private async Task<HttpClient> ClientForUserAsync(int userId)
        {
            await using var db = fx.CreateDbContext();
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            using var scope = fx.Factory.Services.CreateScope();
            var token = scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateToken(user, "Verified");
            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client;
        }
    }
}
