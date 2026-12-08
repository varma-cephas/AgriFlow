using System.Text.RegularExpressions;
using backend.Data;
using DotNet.Testcontainers.Builders;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Testcontainers.MsSql;

namespace tests.Infrastructure
{
    /// <summary>
    /// One real SQL Server 2022 (Docker, via Testcontainers) for the whole test run.
    /// Creates AgriFlowDb_Test, runs agriFlow_schema.sql, docs/sql/0xx_*.sql and seed.sql,
    /// then boots the API against it. If Docker isn't running the tests are skipped.
    /// </summary>
    public sealed class SqlServerFixture : IAsyncLifetime
    {
        public const string DockerNotRunning = "Docker is not running – SQL Server integration tests skipped";
        private const string DatabaseName = "AgriFlowDb_Test";

        private MsSqlContainer? _container;
        private readonly string _keysPath = Path.Combine(Path.GetTempPath(), $"agriflow-test-keys-{Guid.NewGuid():N}");

        public bool DockerAvailable { get; private set; }
        public string ConnectionString { get; private set; } = string.Empty;
        public SqlApiFactory Factory { get; private set; } = null!;
        public SeedUserSignIn SignIn { get; private set; } = null!;

        public async Task InitializeAsync()
        {
            try
            {
                _container = new MsSqlBuilder("mcr.microsoft.com/mssql/server:2022-latest").Build();
                await _container.StartAsync();
            }
            catch (Exception ex) when (IsDockerUnavailable(ex))
            {
                // CI sets AGRIFLOW_REQUIRE_DOCKER=true so these tests fail there instead of being skipped
                if (string.Equals(Environment.GetEnvironmentVariable("AGRIFLOW_REQUIRE_DOCKER"), "true", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Docker is required (AGRIFLOW_REQUIRE_DOCKER=true) but is not available.", ex);

                DockerAvailable = false;
                return;
            }

            DockerAvailable = true;

            var master = _container.GetConnectionString();
            await using (var conn = new SqlConnection(master))
            {
                await conn.OpenAsync();
                await using var cmd = new SqlCommand($"CREATE DATABASE [{DatabaseName}];", conn);
                await cmd.ExecuteNonQueryAsync();
            }

            ConnectionString = new SqlConnectionStringBuilder(master) { InitialCatalog = DatabaseName }.ConnectionString;

            foreach (var script in DatabaseScripts())
                await RunScriptAsync(script);

            Directory.CreateDirectory(_keysPath);
            Factory = new SqlApiFactory(ConnectionString, _keysPath);
            SignIn = new SeedUserSignIn(Factory);
        }

        public async Task DisposeAsync()
        {
            if (Factory is not null)
                await Factory.DisposeAsync();
            if (_container is not null)
                await _container.DisposeAsync();
            try { Directory.Delete(_keysPath, recursive: true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }

        /// <summary>Call at the start of every SQL test (inside a [SkippableFact]).</summary>
        public void SkipIfNoDocker() => Skip.IfNot(DockerAvailable, DockerNotRunning);

        /// <summary>A DbContext on the test database, for arranging data and checking results.</summary>
        public AppDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<AppDbContext>().UseSqlServer(ConnectionString).Options);

        // agriFlow_schema.sql, then docs/sql/002, 003, 004 … in order, then seed.sql
        private static IEnumerable<string> DatabaseScripts()
        {
            var docs = Path.Combine(RepoRoot(), "backend", "docs");
            yield return Path.Combine(docs, "agriFlow_schema.sql");

            var numbered = Directory.GetFiles(Path.Combine(docs, "sql"), "0*.sql")
                .OrderBy(Path.GetFileName, StringComparer.Ordinal);
            foreach (var file in numbered)
                yield return file;

            yield return Path.Combine(docs, "sql", "seed.sql");
        }

        private async Task RunScriptAsync(string path)
        {
            var sql = await File.ReadAllTextAsync(path);
            // Batches are separated by lines that only contain GO
            var batches = Regex.Split(sql, @"^\s*GO\s*;?\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase)
                .Where(b => !string.IsNullOrWhiteSpace(b));

            await using var conn = new SqlConnection(ConnectionString);
            await conn.OpenAsync();
            foreach (var batch in batches)
            {
                await using var cmd = new SqlCommand(batch, conn) { CommandTimeout = 120 };
                try
                {
                    await cmd.ExecuteNonQueryAsync();
                }
                catch (SqlException ex)
                {
                    throw new InvalidOperationException($"{Path.GetFileName(path)} failed: {ex.Message}", ex);
                }
            }
        }

        private static string RepoRoot()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "backend", "docs", "agriFlow_schema.sql")))
                dir = dir.Parent;
            return dir?.FullName ?? throw new DirectoryNotFoundException("Could not find backend/docs/agriFlow_schema.sql above the test folder.");
        }

        private static bool IsDockerUnavailable(Exception ex)
        {
            for (var e = ex; e is not null; e = e.InnerException)
                if (e is DockerUnavailableException || e.GetType().Name.Contains("DockerUnavailable", StringComparison.Ordinal))
                    return true;
            return false;
        }
    }

    [CollectionDefinition(Name)]
    public class SqlServerCollection : ICollectionFixture<SqlServerFixture>
    {
        public const string Name = "SQL Server";
    }

    /// <summary>The API, pointed at the Testcontainers database, with test-only secrets.</summary>
    public sealed class SqlApiFactory : WebApplicationFactory<Program>
    {
        private readonly string _connectionString;

        public SqlApiFactory(string connectionString, string keysPath)
        {
            _connectionString = connectionString;
            // Read by Program.cs while the app is being built, so they are set as environment variables
            // (the same way AgriFlowWebAppFactory does it).
            Environment.SetEnvironmentVariable("Jwt__Key", "AgriFlow_Integration_Test_Signing_Key_At_Least_32_Bytes!");
            Environment.SetEnvironmentVariable("Jwt__Issuer", "AgriFlow");
            Environment.SetEnvironmentVariable("Jwt__Audience", "AgriFlowClient");
            Environment.SetEnvironmentVariable("NationalId__HmacKey", "AgriFlow_Integration_Test_Hmac_Key_At_Least_32_Bytes!");
            Environment.SetEnvironmentVariable("DataProtection__KeysPath", keysPath);
            // Uploaded files go to a throwaway folder, never into the backend project
            Environment.SetEnvironmentVariable("FileStorage__Provider", "Local");
            Environment.SetEnvironmentVariable("FileStorage__LocalPath",
                Path.Combine(Path.GetTempPath(), "agriflow-test-uploads", Guid.NewGuid().ToString("N")));
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
                services.RemoveAll<DbContextOptions<AppDbContext>>();
                services.RemoveAll<AppDbContext>();
                services.AddDbContext<AppDbContext>(options => options.UseSqlServer(_connectionString));
            });
        }
    }
}
