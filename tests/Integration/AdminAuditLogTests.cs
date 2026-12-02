using backend.Models.Admin;
using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http.Json;
using tests.Infrastructure;
using Xunit;

namespace tests.Integration
{
    public class AdminAuditLogTests : IClassFixture<AgriFlowWebAppFactory>
    {
        private readonly AgriFlowWebAppFactory _factory;

        public AdminAuditLogTests(AgriFlowWebAppFactory factory)
        {
            _factory = factory;
        }

        [Fact]
        public async Task Admin_CanFetchFilteredAuditLogs_WhileNonAdminIsForbidden()
        {
            var (adminClient, _) = await TestAuthHelper.CreateAuthenticatedClientAsync(_factory, "Admin");
            var (agentClient, _) = await TestAuthHelper.CreateAuthenticatedClientAsync(_factory, "Agent");

            var forbiddenRes = await agentClient.GetAsync("/api/admin/audit-logs");
            Assert.Equal(HttpStatusCode.Forbidden, forbiddenRes.StatusCode);

            var okRes = await adminClient.GetAsync("/api/admin/audit-logs?page=1&pageSize=10");
            Assert.Equal(HttpStatusCode.OK, okRes.StatusCode);

            var payload = await okRes.Content.ReadFromJsonAsync<AdminAuditLogPagedResponse>();
            Assert.NotNull(payload);
        }
    }
}
