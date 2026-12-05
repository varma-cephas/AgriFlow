using System.Security.Claims;
using backend.Controllers;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace tests.Unit
{
    /// <summary>Which farmer a Farmer/Agent request acts for (no database: the access check is mocked).</summary>
    public class FarmerScopeTests
    {
        private sealed class TestController : ControllerBase;

        private static TestController ControllerFor(int userId, string role) => new()
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(
                        [new Claim(ClaimTypes.NameIdentifier, userId.ToString()), new Claim(ClaimTypes.Role, role)], "Test"))
                }
            }
        };

        private static int StatusOf(IActionResult? result) => result switch
        {
            ObjectResult o => o.StatusCode ?? 200,
            StatusCodeResult s => s.StatusCode,
            _ => 0
        };

        private static string? MessageOf(IActionResult? result) =>
            (result as ObjectResult)?.Value?.GetType().GetProperty("message")?.GetValue(((ObjectResult)result!).Value) as string;

        [Fact]
        public async Task Farmer_ActsForThemselves_WithoutAnyAccessCheck()
        {
            var access = new Mock<IFarmerAccessService>(MockBehavior.Strict);

            var (farmerId, error) = await ControllerFor(5, "Farmer").ResolveFarmerAsync(access.Object, null, default);

            Assert.Null(error);
            Assert.Equal(5, farmerId);
            access.VerifyNoOtherCalls();
        }

        [Fact]
        public async Task Farmer_AskingForAnotherFarm_Gets403()
        {
            var access = new Mock<IFarmerAccessService>(MockBehavior.Strict);

            var (_, error) = await ControllerFor(5, "Farmer").ResolveFarmerAsync(access.Object, 6, default);

            Assert.Equal(403, StatusOf(error));
        }

        [Fact]
        public async Task Agent_WithoutFarmerId_Gets400()
        {
            var access = new Mock<IFarmerAccessService>(MockBehavior.Strict);

            var (_, error) = await ControllerFor(2, "Agent").ResolveFarmerAsync(access.Object, null, default);

            Assert.Equal(400, StatusOf(error));
        }

        [Theory]
        [InlineData(FarmerAccessStatus.Allowed, 0)]
        [InlineData(FarmerAccessStatus.NotAssigned, 403)]
        [InlineData(FarmerAccessStatus.FarmerNotFound, 404)]
        public async Task Agent_ResultFollowsTheAssignmentCheck(FarmerAccessStatus status, int expectedStatus)
        {
            var access = new Mock<IFarmerAccessService>();
            access.Setup(a => a.CheckAgentAccessAsync(2, 7, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new FarmerAccessResult(status, "Test Farmer"));

            var (farmerId, error) = await ControllerFor(2, "Agent").ResolveFarmerAsync(access.Object, 7, default);

            access.Verify(a => a.CheckAgentAccessAsync(2, 7, It.IsAny<CancellationToken>()), Times.Once);
            if (expectedStatus == 0)
            {
                Assert.Null(error);
                Assert.Equal(7, farmerId);
            }
            else
            {
                Assert.Equal(expectedStatus, StatusOf(error));
                Assert.False(string.IsNullOrWhiteSpace(MessageOf(error)));
            }
        }

        [Fact]
        public async Task OtherRoles_Get403()
        {
            var access = new Mock<IFarmerAccessService>(MockBehavior.Strict);

            var (_, error) = await ControllerFor(3, "Buyer").ResolveFarmerAsync(access.Object, 7, default);

            Assert.Equal(403, StatusOf(error));
        }
    }
}
