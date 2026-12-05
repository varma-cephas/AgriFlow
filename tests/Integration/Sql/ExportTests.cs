using System.Net;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class ExportTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task SeedStockExport_ReturnsCsvWithDatedFileName()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            await FarmScenario.CreateSeedStockAsync(farmer, 7m);

            var response = await farmer.GetAsync("/api/export/seed-stock");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
            Assert.Equal($"seed-stock_{DateTime.UtcNow:yyyy-MM-dd}.csv", response.Content.Headers.ContentDisposition?.FileNameStar ?? response.Content.Headers.ContentDisposition?.FileName);
            var csv = await response.Content.ReadAsStringAsync();
            Assert.StartsWith("Crop,Variety,Supplier,Quantity,Unit", csv.TrimStart('﻿'));
            Assert.Contains("Tomato,", csv);
        }

        [SkippableFact]
        public async Task AdminExports_AreAdminOnly()
        {
            fx.SkipIfNoDocker();
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            Assert.Equal(HttpStatusCode.Forbidden, (await buyer.GetAsync("/api/export/admin/audit-log")).StatusCode);

            var invoices = await buyer.GetAsync("/api/export/invoices");
            await FarmScenario.ExpectAsync(invoices, HttpStatusCode.OK);
            Assert.Equal("text/csv", invoices.Content.Headers.ContentType?.MediaType);
        }
    }
}
