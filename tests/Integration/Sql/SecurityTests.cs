using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Models.Auth;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Sign-in lockout, admin password / authenticator reset, unlock, and the security alerts.
    // Sign-ins call IAuthService directly: the HTTP auth endpoints are rate limited for the whole suite.
    [Collection(SqlServerCollection.Name)]
    public class SecurityTests(SqlServerFixture fx)
    {
        private const string Password = "Farm@2026pass";

        private async Task<(int UserId, string Email)> FarmerWithPasswordAsync()
        {
            var userId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            await using var db = fx.CreateDbContext();
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(Password);
            await db.SaveChangesAsync();
            return (userId, user.Email!);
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

        // A fresh scope per call, like separate HTTP requests
        private async Task<(bool Success, string Message, LoginChallengeResponse? Data)> LoginAsync(string email, string password)
        {
            using var scope = fx.Factory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<IAuthService>()
                .LoginAsync(new LoginRequest { Email = email, Password = password });
        }

        // ---------------- Lockout ----------------

        [SkippableFact]
        public async Task FiveWrongPasswords_LockSignIn_EvenWithTheRightPassword_UntilAnAdminUnlocks()
        {
            fx.SkipIfNoDocker();
            var (userId, email) = await FarmerWithPasswordAsync();

            for (var i = 1; i < SecurityRules.MaxFailedLogins; i++)
            {
                var wrong = await LoginAsync(email, "Wrong@pass1");
                Assert.False(wrong.Success);
                Assert.Equal("Invalid email or password.", wrong.Message);
            }

            var fifth = await LoginAsync(email, "Wrong@pass1");
            Assert.False(fifth.Success);
            Assert.Contains("locked", fifth.Message);

            // The right password doesn't get through while locked
            var right = await LoginAsync(email, Password);
            Assert.False(right.Success);
            Assert.Contains("locked", right.Message);

            await using (var db = fx.CreateDbContext())
            {
                var user = await db.Users.SingleAsync(u => u.Id == userId);
                Assert.NotNull(user.LockedUntil);
                Assert.True(user.LockedUntil > DateTime.UtcNow.AddMinutes(SecurityRules.LockoutMinutes - 1));

                var attempts = await db.LoginAttempts.Where(a => a.UserId == userId).Select(a => a.Outcome).ToListAsync();
                Assert.Equal(SecurityRules.MaxFailedLogins, attempts.Count(o => o == LoginOutcome.WrongPassword));
                Assert.Contains(LoginOutcome.Locked, attempts);

                var lockEntry = await db.AuditLogs.SingleAsync(a => a.ActorUserId == userId && a.Action == "AccountLocked");
                Assert.Equal(AuditSeverity.Warning, lockEntry.Severity);
                Assert.True(await db.Notifications.AnyAsync(n => n.UserId == userId && n.Type == "AccountLocked"));
            }

            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var security = await admin.GetFromJsonAsync<AdminUserSecurityDto>($"/api/admin/users/{userId}/security");
            Assert.NotNull(security!.LockedUntil);
            Assert.True(security.FailedLast30Days >= SecurityRules.MaxFailedLogins);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{userId}/unlock", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{userId}/unlock", null), HttpStatusCode.BadRequest);

            var afterUnlock = await LoginAsync(email, Password);
            Assert.True(afterUnlock.Success);
        }

        [SkippableFact]
        public async Task ARightPassword_EndsTheRunOfFailures()
        {
            fx.SkipIfNoDocker();
            var (userId, email) = await FarmerWithPasswordAsync();

            for (var i = 1; i < SecurityRules.MaxFailedLogins; i++)
                await LoginAsync(email, "Wrong@pass1");
            Assert.True((await LoginAsync(email, Password)).Success);
            Assert.False((await LoginAsync(email, "Wrong@pass1")).Success);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            Assert.Null(user.LockedUntil);
            Assert.Equal(1, user.FailedLoginCount);
        }

        [SkippableFact]
        public async Task SignInWithAnUnknownEmail_IsRecorded_WithTheSameMessage()
        {
            fx.SkipIfNoDocker();
            var email = $"nobody-{Guid.NewGuid():N}@agriflow.test";

            var result = await LoginAsync(email, "Whatever@123");
            Assert.False(result.Success);
            Assert.Equal("Invalid email or password.", result.Message);

            await using var db = fx.CreateDbContext();
            var attempt = await db.LoginAttempts.SingleAsync(a => a.Email == email);
            Assert.Equal(LoginOutcome.UnknownAccount, attempt.Outcome);
            Assert.Null(attempt.UserId);
        }

        // ---------------- Admin password reset ----------------

        [SkippableFact]
        public async Task AdminPasswordReset_GivesATemporaryPassword_EndsSessions_AndForcesANewPassword()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var (userId, email) = await FarmerWithPasswordAsync();
            var farmer = await ClientForUserAsync(userId);
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/auth/me"), HttpStatusCode.OK);

            var response = await admin.PostAsync($"/api/admin/users/{userId}/reset-password", null);
            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            var reset = await response.Content.ReadFromJsonAsync<AdminPasswordResetResponse>();
            Assert.False(string.IsNullOrWhiteSpace(reset!.TemporaryPassword));

            // Signed out everywhere, and the old password no longer works
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);
            Assert.False((await LoginAsync(email, Password)).Success);

            var signIn = await LoginAsync(email, reset.TemporaryPassword);
            Assert.True(signIn.Success);
            Assert.True(signIn.Data!.RequiresPasswordChange);

            using (var scope = fx.Factory.Services.CreateScope())
            {
                var auth = scope.ServiceProvider.GetRequiredService<IAuthService>();
                Assert.False((await auth.ChangeInitialPasswordAsync(userId, reset.TemporaryPassword)).Success);
                Assert.True((await auth.ChangeInitialPasswordAsync(userId, "Brand@New2026")).Success);
            }

            await using var db = fx.CreateDbContext();
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            Assert.False(user.MustChangePassword);
            Assert.True(BCrypt.Net.BCrypt.Verify("Brand@New2026", user.PasswordHash));

            var entry = await db.AuditLogs.SingleAsync(a => a.EntityId == userId.ToString() && a.Action == "AdminResetPassword");
            Assert.Equal(AuditSeverity.Critical, entry.Severity);
            Assert.DoesNotContain(reset.TemporaryPassword, entry.Summary);
        }

        [SkippableFact]
        public async Task ThePasswordChangeStep_IsOnlyOpenWhileATemporaryPasswordIsInUse()
        {
            fx.SkipIfNoDocker();
            var (userId, _) = await FarmerWithPasswordAsync();

            using var scope = fx.Factory.Services.CreateScope();
            var result = await scope.ServiceProvider.GetRequiredService<IAuthService>()
                .ChangeInitialPasswordAsync(userId, "Sneaky@Change1");
            Assert.False(result.Success);
        }

        [SkippableFact]
        public async Task AdminCannotResetTheirOwnPassword_OrOneForAFarmerWithoutSignIn()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var adminId = await AdminScenario.UserIdAsync(fx, FarmScenario.Admin);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{adminId}/reset-password", null), HttpStatusCode.BadRequest);

            int managedId;
            await using (var db = fx.CreateDbContext())
            {
                var managed = new AppUser
                {
                    FullName = "Agent Managed Farmer",
                    Email = $"nondigital.{Guid.NewGuid():N}"[..24] + "@agriflow.local",
                    PasswordHash = Convert.ToBase64String(Guid.NewGuid().ToByteArray()),
                    Role = "Farmer"
                };
                db.Users.Add(managed);
                await db.SaveChangesAsync();
                managedId = managed.Id;
            }

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{managedId}/reset-password", null), HttpStatusCode.BadRequest);
            var security = await admin.GetFromJsonAsync<AdminUserSecurityDto>($"/api/admin/users/{managedId}/security");
            Assert.False(security!.CanSignIn);
        }

        // ---------------- Admin authenticator reset ----------------

        [SkippableFact]
        public async Task AdminAuthenticatorReset_RemovesTheApp_SoTheUserLinksANewOne()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var (userId, email) = await FarmerWithPasswordAsync();

            await using (var db = fx.CreateDbContext())
            {
                var user = await db.Users.SingleAsync(u => u.Id == userId);
                user.IsMfaEnabled = true;
                user.TotpSecretEncrypted = "encrypted-secret";
                user.MfaRecoveryCodesHash = "[]";
                await db.SaveChangesAsync();
            }

            Assert.True((await LoginAsync(email, Password)).Data!.RequiresMfa);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{userId}/reset-authenticator", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{userId}/reset-authenticator", null), HttpStatusCode.BadRequest);

            var next = await LoginAsync(email, Password);
            Assert.True(next.Data!.RequiresMfaSetup);
            Assert.False(next.Data.RequiresPasswordChange);

            await using var check = fx.CreateDbContext();
            var reset = await check.Users.SingleAsync(u => u.Id == userId);
            Assert.False(reset.IsMfaEnabled);
            Assert.Null(reset.TotpSecretEncrypted);
            Assert.Null(reset.MfaRecoveryCodesHash);
            Assert.Equal(AuditSeverity.Critical,
                (await check.AuditLogs.SingleAsync(a => a.EntityId == userId.ToString() && a.Action == "AdminResetAuthenticator")).Severity);
        }

        // ---------------- Alerts and logging ----------------

        [SkippableFact]
        public async Task RefusedPages_AreLoggedAsAccessDenied_AndRaiseAnAlert()
        {
            fx.SkipIfNoDocker();
            var (userId, _) = await FarmerWithPasswordAsync();
            var farmer = await ClientForUserAsync(userId);

            for (var i = 0; i < SecurityRules.RepeatedBlocked; i++)
                await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/admin/security/overview"), HttpStatusCode.Forbidden);

            await using (var db = fx.CreateDbContext())
            {
                var denied = await db.AuditLogs.Where(a => a.ActorUserId == userId && a.Action == "AccessDenied").ToListAsync();
                Assert.Equal(SecurityRules.RepeatedBlocked, denied.Count);
                Assert.All(denied, d => Assert.Equal(AuditSeverity.Warning, d.Severity));
                Assert.All(denied, d => Assert.Contains("/api/admin/security/overview", d.Summary));
            }

            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var overview = await admin.GetFromJsonAsync<SecurityOverviewDto>("/api/admin/security/overview?hours=1");
            var alert = Assert.Single(overview!.Alerts, a => a.Key == $"blocked:{userId}");
            Assert.Equal("AccessViolations", alert.Type);

            // The level filter on the audit log
            var alertsOnly = await admin.GetFromJsonAsync<AdminAuditLogPagedResponse>("/api/admin/audit-logs?severity=Alerts&pageSize=100");
            Assert.NotEmpty(alertsOnly!.Items);
            Assert.All(alertsOnly.Items, i => Assert.NotEqual(AuditSeverity.Info, i.Severity));
        }

        [SkippableFact]
        public async Task Overview_FlagsPasswordGuessing_AndOneAddressTryingManyAccounts()
        {
            fx.SkipIfNoDocker();
            var target = $"target-{Guid.NewGuid():N}@agriflow.test";
            var sprayIp = $"203.0.113.{Random.Shared.Next(1, 254)}";

            await using (var db = fx.CreateDbContext())
            {
                for (var i = 0; i < SecurityRules.GuessingFailures; i++)
                    db.LoginAttempts.Add(new LoginAttempt { Email = target, IpAddress = "198.51.100.7", Outcome = LoginOutcome.UnknownAccount });
                for (var i = 0; i < SecurityRules.SprayAccounts; i++)
                    db.LoginAttempts.Add(new LoginAttempt { Email = $"spray{i}-{Guid.NewGuid():N}@agriflow.test", IpAddress = sprayIp, Outcome = LoginOutcome.WrongPassword });
                await db.SaveChangesAsync();
            }

            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var overview = await admin.GetFromJsonAsync<SecurityOverviewDto>("/api/admin/security/overview");

            var guessing = Assert.Single(overview!.Alerts, a => a.Key == $"guessing:{target}");
            Assert.Equal(SecurityRules.GuessingFailures, guessing.Count);
            var spray = Assert.Single(overview.Alerts, a => a.Key == $"spray:{sprayIp}");
            Assert.Equal(AuditSeverity.Critical, spray.Severity);

            var signIns = await admin.GetFromJsonAsync<SignInAttemptPagedResponse>($"/api/admin/security/sign-ins?outcome=Failed&search={sprayIp}");
            Assert.Equal(SecurityRules.SprayAccounts, signIns!.TotalCount);
        }

        [SkippableFact]
        public async Task ExportingTheUserList_IsAudited()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var adminId = await AdminScenario.UserIdAsync(fx, FarmScenario.Admin);
            var stamp = DateTime.UtcNow.AddSeconds(-1);

            await FarmScenario.ExpectAsync(await admin.GetAsync("/api/admin/users/export?role=Farmer"), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var entry = await db.AuditLogs.SingleAsync(a => a.ActorUserId == adminId && a.Action == "ExportedUsers" && a.At >= stamp);
            Assert.Equal(AuditSeverity.Warning, entry.Severity);
        }
    }
}
