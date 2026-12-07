using System.Net;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.ListingReports;
using backend.Models.Marketplace;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class AdminModerationTests(SqlServerFixture fx)
    {
        private async Task<string> ListingCodeAsync(int listingId)
        {
            await using var db = fx.CreateDbContext();
            return await db.Listings.Where(l => l.Id == listingId).Select(l => l.ListingCode).SingleAsync();
        }

        private static async Task<bool> InMarketplaceAsync(HttpClient buyer, int listingId, string code)
        {
            var page = await buyer.GetFromJsonAsync<MarketplaceResponse>($"/api/marketplace?search={Uri.EscapeDataString(code)}");
            return page!.Items.Any(i => i.Id == listingId);
        }

        private async Task<int> ReportAsync(HttpClient buyer, int listingId)
        {
            var response = await buyer.PostAsJsonAsync("/api/listing-reports", new ReportListingRequest { ListingId = listingId, Reason = "Photos look copied from the internet" });
            await FarmScenario.ExpectAsync(response, HttpStatusCode.Created);
            return (await response.Content.ReadFromJsonAsync<ReportListingResponse>())!.ReportId;
        }

        [SkippableFact]
        public async Task BuyerReportsAListing_TheReportIsOpen_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);

            var reportId = await ReportAsync(buyer, listing.ListingId);

            await using var db = fx.CreateDbContext();
            var report = await db.ListingReports.AsNoTracking().SingleAsync(r => r.Id == reportId);
            Assert.Equal("Open", report.Status);
            Assert.Equal(listing.ListingId, report.ListingId);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "ListingReport" && a.EntityId == reportId.ToString() && a.Action == "Reported listing"));
        }

        [SkippableFact]
        public async Task HidingAListing_RemovesItFromTheMarketplace_AndHidingAgainReturns409()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var code = await ListingCodeAsync(listing.ListingId);
            Assert.True(await InMarketplaceAsync(buyer, listing.ListingId, code));

            var hide = await admin.PostAsJsonAsync($"/api/admin/listings/{listing.ListingId}/hide", new HideListingRequest { Reason = "Misleading photos" });
            var again = await admin.PostAsJsonAsync($"/api/admin/listings/{listing.ListingId}/hide", new HideListingRequest { Reason = "Twice" });

            await FarmScenario.ExpectAsync(hide, HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(again, HttpStatusCode.Conflict);
            Assert.False(await InMarketplaceAsync(buyer, listing.ListingId, code));
            await using var db = fx.CreateDbContext();
            Assert.Equal("Hidden", await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.Status).SingleAsync());
            Assert.Equal(1, await db.AuditLogs.CountAsync(a =>
                a.Entity == "Listing" && a.EntityId == listing.ListingId.ToString() && a.Action == "Hidden listing"));
        }

        [SkippableFact]
        public async Task HidingWithoutAReason_Returns400_AndKeepsTheListing()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);

            var response = await admin.PostAsJsonAsync($"/api/admin/listings/{listing.ListingId}/hide", new HideListingRequest { Reason = " " });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.Equal("Available", await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.Status).SingleAsync());
        }

        [SkippableFact]
        public async Task KeepingAReport_MarksItReviewed_AndTheListingStaysVisible()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 30m);
            var reportId = await ReportAsync(buyer, listing.ListingId);

            var response = await admin.PostAsJsonAsync($"/api/admin/reports/{reportId}/keep", new KeepReportRequest { Note = "Photos are the farmer's own" });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using var db = fx.CreateDbContext();
            var report = await db.ListingReports.AsNoTracking().SingleAsync(r => r.Id == reportId);
            Assert.Equal("Kept", report.Status);
            Assert.NotNull(report.ReviewedAt);
            Assert.Equal("Available", await db.Listings.Where(l => l.Id == listing.ListingId).Select(l => l.Status).SingleAsync());
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "ListingReport" && a.EntityId == reportId.ToString() && a.Action == "Kept listing"));
        }

        [SkippableFact]
        public async Task SoldOutListings_AreNotShownInTheMarketplace()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 12m);
            var code = await ListingCodeAsync(listing.ListingId);

            await OrderScenario.PlaceAsync(fx, buyer, listing.ListingId, 12m);

            Assert.False(await InMarketplaceAsync(buyer, listing.ListingId, code));
        }
    }
}
