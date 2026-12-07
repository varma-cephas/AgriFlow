using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Land title / ID photo / RDB certificate uploads: type checks, who can see them, and replacing
    [Collection(SqlServerCollection.Name)]
    public class VerificationDocumentTests(SqlServerFixture fx)
    {
        private static readonly byte[] Pdf = "%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"u8.ToArray();
        private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];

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

        private static Task<HttpResponseMessage> UploadAsync(HttpClient client, string type, byte[] bytes, string fileName,
            string browserContentType = "application/pdf")
        {
            var form = new MultipartFormDataContent();
            form.Add(new StringContent(type), "type");
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = new MediaTypeHeaderValue(browserContentType);
            form.Add(file, "file", fileName);
            return client.PostAsync("/api/verification/documents", form);
        }

        [SkippableFact]
        public async Task Farmer_UploadsALandTitle_OnlyTheFarmerAndAdminsCanOpenIt()
        {
            fx.SkipIfNoDocker();
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Unverified");
            var otherFarmerId = await AdminScenario.CreateFarmAsync(fx, "Unverified");
            var farmer = await ClientForUserAsync(farmerId);
            var otherFarmer = await ClientForUserAsync(otherFarmerId);
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);

            var upload = await UploadAsync(farmer, "LandTitle", Pdf, "../../etc/my land title.pdf");
            await FarmScenario.ExpectAsync(upload, HttpStatusCode.OK);
            var doc = (await upload.Content.ReadFromJsonAsync<VerificationDocumentDto>())!;
            Assert.Equal("LandTitle", doc.Type);
            Assert.Equal("application/pdf", doc.ContentType);
            Assert.Equal("my land title.pdf", doc.FileName);   // no folders from the browser

            var mine = await farmer.GetFromJsonAsync<MyVerificationDocumentsResponse>("/api/verification/documents");
            Assert.True(mine!.CanUpload);
            Assert.Contains("NationalId", mine.AllowedTypes);
            Assert.Single(mine.Documents, d => d.Id == doc.Id);

            var asAdmin = await admin.GetAsync($"/api/verification/documents/{doc.Id}/file");
            await FarmScenario.ExpectAsync(asAdmin, HttpStatusCode.OK);
            Assert.Equal(Pdf, await asAdmin.Content.ReadAsByteArrayAsync());
            Assert.Equal("nosniff", asAdmin.Headers.GetValues("X-Content-Type-Options").Single());

            await FarmScenario.ExpectAsync(await farmer.GetAsync($"/api/verification/documents/{doc.Id}/file"), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await otherFarmer.GetAsync($"/api/verification/documents/{doc.Id}/file"), HttpStatusCode.NotFound);
            await FarmScenario.ExpectAsync(await otherFarmer.DeleteAsync($"/api/verification/documents/{doc.Id}"), HttpStatusCode.NotFound);

            // The admin sees it on the farm's verification entry
            var farms = await admin.GetFromJsonAsync<FarmVerificationListResponse>("/api/admin/verification/farms?status=Unverified");
            var farm = Assert.Single(farms!.Items, f => f.FarmerId == farmerId);
            Assert.Single(farm.Documents, d => d.Id == doc.Id);
        }

        [SkippableFact]
        public async Task OnlyRealPdfJpgOrPngFiles_Of5MbOrLess_AndOnlyTheRightTypes()
        {
            fx.SkipIfNoDocker();
            var farmer = await ClientForUserAsync(await AdminScenario.CreateFarmAsync(fx, "Unverified"));

            // A text file named .pdf and sent as application/pdf is still refused
            await FarmScenario.ExpectAsync(
                await UploadAsync(farmer, "LandTitle", "not really a pdf"u8.ToArray(), "title.pdf"), HttpStatusCode.BadRequest);

            var tooBig = new byte[5 * 1024 * 1024 + 1];
            Pdf.CopyTo(tooBig, 0);
            await FarmScenario.ExpectAsync(await UploadAsync(farmer, "LandTitle", tooBig, "big.pdf"), HttpStatusCode.BadRequest);

            // Farms don't upload RDB certificates
            await FarmScenario.ExpectAsync(await UploadAsync(farmer, "RdbCertificate", Pdf, "rdb.pdf"), HttpStatusCode.BadRequest);

            // A PNG sent with the wrong browser type is stored as what it really is
            var png = await UploadAsync(farmer, "NationalId", Png, "id.pdf", browserContentType: "application/pdf");
            await FarmScenario.ExpectAsync(png, HttpStatusCode.OK);
            var doc = (await png.Content.ReadFromJsonAsync<VerificationDocumentDto>())!;
            Assert.Equal("image/png", doc.ContentType);
            Assert.EndsWith(".png", doc.FileName);
        }

        [SkippableFact]
        public async Task UploadingTheSameTypeAgain_ReplacesIt_AndVerifiedAccountsCannotChangeDocuments()
        {
            fx.SkipIfNoDocker();
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Unverified");
            var farmer = await ClientForUserAsync(farmerId);

            await FarmScenario.ExpectAsync(await UploadAsync(farmer, "LandTitle", Pdf, "first.pdf"), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await UploadAsync(farmer, "LandTitle", Pdf, "second.pdf"), HttpStatusCode.OK);

            await using (var db = fx.CreateDbContext())
            {
                var titles = await db.VerificationDocuments.Where(d => d.FarmerUserId == farmerId && d.Type == "LandTitle").ToListAsync();
                Assert.Equal("second.pdf", Assert.Single(titles).FileName);
            }

            var verified = await ClientForUserAsync(await AdminScenario.CreateFarmAsync(fx, "Verified"));
            await FarmScenario.ExpectAsync(await UploadAsync(verified, "LandTitle", Pdf, "late.pdf"), HttpStatusCode.Forbidden);
        }

        [SkippableFact]
        public async Task Buyer_UploadsTheRdbCertificate_ForTheirBusiness()
        {
            fx.SkipIfNoDocker();
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);
            int buyerUserId;
            await using (var db = fx.CreateDbContext())
                buyerUserId = await db.Users.Where(u => u.BuyerBusinessId == businessId).Select(u => u.Id).SingleAsync();
            var buyer = await ClientForUserAsync(buyerUserId);
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);

            await FarmScenario.ExpectAsync(await UploadAsync(buyer, "LandTitle", Pdf, "x.pdf"), HttpStatusCode.BadRequest);
            var upload = await UploadAsync(buyer, "RdbCertificate", Pdf, "rdb.pdf");
            await FarmScenario.ExpectAsync(upload, HttpStatusCode.OK);
            var doc = (await upload.Content.ReadFromJsonAsync<VerificationDocumentDto>())!;

            await using (var db = fx.CreateDbContext())
                Assert.Equal(businessId, await db.VerificationDocuments.Where(d => d.Id == doc.Id).Select(d => d.BuyerBusinessId).SingleAsync());

            await FarmScenario.ExpectAsync(await farmer.GetAsync($"/api/verification/documents/{doc.Id}/file"), HttpStatusCode.NotFound);
            await FarmScenario.ExpectAsync(await buyer.DeleteAsync($"/api/verification/documents/{doc.Id}"), HttpStatusCode.NoContent);
        }
    }
}
