using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.Notifications;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // In-app notifications: written with the change that causes them, read and cleared by their owner only
    [Collection(SqlServerCollection.Name)]
    public class NotificationTests(SqlServerFixture fx)
    {
        // Signs a full token straight from the API's token service, so no auth requests are spent
        private async Task<HttpClient> ClientForUserAsync(int userId)
        {
            await using var db = fx.CreateDbContext();
            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .SingleAsync(u => u.Id == userId);
            var status = user.FarmerProfile?.VerificationStatus ?? user.BuyerBusiness?.VerificationStatus ?? "Verified";

            using var scope = fx.Factory.Services.CreateScope();
            var token = scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateToken(user, status);

            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client;
        }

        [SkippableFact]
        public async Task RejectingAFarm_NotifiesTheFarmer_WhoCanMarkItRead()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Unverified");
            var farmer = await ClientForUserAsync(farmerId);

            await FarmScenario.ExpectAsync(
                await admin.PostAsJsonAsync($"/api/admin/verification/farms/{farmerId}/reject",
                    new RejectVerificationRequest { Reason = "Land UPI does not match the district" }),
                HttpStatusCode.OK);

            var list = await farmer.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
            Assert.Equal(1, list!.UnreadCount);
            var note = Assert.Single(list.Items);
            Assert.Equal("FarmRejected", note.Type);
            Assert.Contains("Land UPI does not match the district", note.Body);
            Assert.Equal("/pending", note.Link);
            Assert.False(note.IsRead);

            await FarmScenario.ExpectAsync(await farmer.PostAsync($"/api/notifications/{note.Id}/read", null), HttpStatusCode.NoContent);

            var count = await farmer.GetFromJsonAsync<UnreadCountResponse>("/api/notifications/unread-count");
            Assert.Equal(0, count!.UnreadCount);
        }

        [SkippableFact]
        public async Task UsersCannotReadOrClearSomeoneElsesNotifications()
        {
            fx.SkipIfNoDocker();
            var ownerId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            var otherId = await AdminScenario.CreateFarmAsync(fx, "Verified");

            long noteId;
            await using (var db = fx.CreateDbContext())
            {
                var row = new backend.Data.Entities.Notification
                {
                    UserId = ownerId, Type = "Test", Title = "Only for the owner", CreatedAt = DateTime.UtcNow
                };
                db.Notifications.Add(row);
                await db.SaveChangesAsync();
                noteId = row.Id;
            }

            var other = await ClientForUserAsync(otherId);
            var otherList = await other.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
            Assert.DoesNotContain(otherList!.Items, n => n.Id == noteId);

            await FarmScenario.ExpectAsync(await other.PostAsync($"/api/notifications/{noteId}/read", null), HttpStatusCode.NotFound);
            await FarmScenario.ExpectAsync(await other.PostAsync("/api/notifications/read-all", null), HttpStatusCode.NoContent);

            await using var check = fx.CreateDbContext();
            Assert.False((await check.Notifications.SingleAsync(n => n.Id == noteId)).IsRead);
        }

        [SkippableFact]
        public async Task Notifications_NeedASignedInUser()
        {
            fx.SkipIfNoDocker();
            var anonymous = fx.Factory.CreateClient();
            await FarmScenario.ExpectAsync(await anonymous.GetAsync("/api/notifications"), HttpStatusCode.Unauthorized);
        }

        private sealed record UnreadCountResponse(int UnreadCount);
    }
}
