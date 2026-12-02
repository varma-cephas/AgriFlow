using backend.Data;
using backend.Data.Entities;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace tests.Infrastructure
{
    public class AgriFlowWebAppFactory : WebApplicationFactory<Program>
    {
        private readonly string _dbName = $"AgriFlowTestDb_{Guid.NewGuid():N}";

        public AgriFlowWebAppFactory()
        {
            Environment.SetEnvironmentVariable("Jwt__Key", "AgriFlow_Integration_Test_Signing_Key_At_Least_32_Bytes!");
            Environment.SetEnvironmentVariable("Jwt__Issuer", "AgriFlow");
            Environment.SetEnvironmentVariable("Jwt__Audience", "AgriFlowClient");
            Environment.SetEnvironmentVariable("Security__NationalIdHmacKey", "AgriFlow_Integration_Test_Hmac_Key_At_Least_32_Bytes!");
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");

            builder.ConfigureServices(services =>
            {
                // Remove EF Core 9's SQL Server configuration delegate as well as DbContextOptions
                services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
                services.RemoveAll<DbContextOptions<AppDbContext>>();
                services.RemoveAll<AppDbContext>();

                services.AddDbContext<AppDbContext>(options =>
                    options.UseInMemoryDatabase(_dbName));

                using var scope = services.BuildServiceProvider().CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Database.EnsureCreated();

                if (!db.Crops.Any())
                {
                    db.Crops.AddRange(
                        new Crop { Name = "Tomato", MaturityDays = 90 },
                        new Crop { Name = "Carrot", MaturityDays = 70 },
                        new Crop { Name = "Beans", MaturityDays = 60 }
                    );
                    db.SaveChanges();
                }
            });
        }
    }
}
