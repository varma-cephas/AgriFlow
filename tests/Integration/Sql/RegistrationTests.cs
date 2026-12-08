using System.Net;
using backend.Models.Auth;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class RegistrationTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task Register_WithAnEmailThatExists_Returns409_AndCreatesNothing()
        {
            fx.SkipIfNoDocker();
            await using var before = fx.CreateDbContext();
            var businessesBefore = await before.BuyerBusinesses.CountAsync();

            var response = await SeedUserSignIn.PostAuthAsync(fx.Factory.CreateClient(), "/api/auth/register/buyer", new RegisterBuyerRequest
            {
                AcceptPrivacyPolicy = true,
                FullName = "Someone Else",
                Email = "BUYER@agriflow.test",          // same as the seed buyer, different case
                Phone = "078 555 0999",
                Password = "Another@1234",
                BusinessName = "Duplicate Email Ltd",
                BusinessType = "Supermarket",
                RdbCompanyCode = "199999999",
                Address = "Remera, Kigali",
                City = "Kigali"
            });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
            Assert.Contains("\"message\"", await response.Content.ReadAsStringAsync());

            await using var after = fx.CreateDbContext();
            Assert.Equal(businessesBefore, await after.BuyerBusinesses.CountAsync());
        }
    }
}
