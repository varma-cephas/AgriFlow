using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Data;
using backend.Data.Entities;
using backend.Models.Auth;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;
using Xunit;

namespace tests.Integration
{
    public class AuthFlowTests : IClassFixture<AgriFlowWebAppFactory>
    {
        private readonly AgriFlowWebAppFactory _factory;

        public AuthFlowTests(AgriFlowWebAppFactory factory)
        {
            _factory = factory;
        }

        [Fact]
        public async Task StaffFirstLogin_RequiresPasswordChangeAndMfaSetup_AndBlocksFullApiUntilComplete()
        {
            var email = $"agent_{Guid.NewGuid():N}@agriflow.test";
            using (var scope = _factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Users.Add(new AppUser
                {
                    FullName = "Grace Agent",
                    Email = email,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("TempPass123!"),
                    Role = "Agent",
                    IsActive = true,
                    IsMfaEnabled = false,
                    MustChangePassword = true   // set by the admin "Create user" flow
                });
                await db.SaveChangesAsync();
            }

            var client = _factory.CreateClient();

            // 1. Login with temporary password returns pre-auth setup challenge
            var loginRes = await client.PostAsJsonAsync(
                "/api/auth/login",
                new LoginRequest { Email = email, Password = "TempPass123!" });

            Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);

            var challenge = await loginRes.Content.ReadFromJsonAsync<LoginChallengeResponse>();
            Assert.NotNull(challenge);
            Assert.True(challenge!.RequiresMfaSetup);
            Assert.True(challenge.RequiresPasswordChange);

            // 2. Pre-auth token is rejected by full API authorization policies with 403 Forbidden
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", challenge.MfaToken);
            var meRes = await client.GetAsync("/api/auth/me");
            Assert.Equal(HttpStatusCode.Forbidden, meRes.StatusCode);

            // 3. Initial password change succeeds with pre-auth setup token
            var pwdRes = await client.PostAsJsonAsync(
                "/api/auth/mfa/change-initial-password",
                new ChangeInitialPasswordRequest("PermanentPass123!"));
            Assert.Equal(HttpStatusCode.OK, pwdRes.StatusCode);
        }

        [Fact]
        public async Task AuthenticatedFarmer_CanAccessOwnProfile_ButCannotAccessAdminEndpoints()
        {
            var (farmerClient, _) = await TestAuthHelper.CreateAuthenticatedClientAsync(_factory, "Farmer");

            var meRes = await farmerClient.GetAsync("/api/auth/me");
            Assert.Equal(HttpStatusCode.OK, meRes.StatusCode);

            var adminRes = await farmerClient.GetAsync("/api/admin/users");
            Assert.Equal(HttpStatusCode.Forbidden, adminRes.StatusCode);
        }
    }
}