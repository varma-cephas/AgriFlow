using backend.Models.Ratings;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    // Farm ratings: buyers rate after a delivery, farms (or their agent) see and report comments
    [ApiController]
    [Route("api/ratings")]
    public class RatingsController(IRatingService ratings, IFarmerAccessService farmerAccess) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        internal static IActionResult ToActionResult<T>(ControllerBase c, RatingResult<T> result) => result.Outcome switch
        {
            RatingOutcome.Success => c.Ok(result.Data),
            RatingOutcome.Forbidden => c.StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            RatingOutcome.NotFound => c.NotFound(new { message = result.Message }),
            RatingOutcome.Conflict => c.Conflict(new { message = result.Message }),
            _ => c.BadRequest(new { message = result.Message })
        };

        private int? BusinessId() =>
            int.TryParse(User.FindFirstValue("buyer_business_id"), out var id) ? id : null;

        // GET /api/ratings/orders/{orderId}  – the farms in a buyer's order and whether each can be rated
        [HttpGet("orders/{orderId:int}")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> GetForOrder(int orderId, CancellationToken ct) =>
            BusinessId() is int businessId
                ? ToActionResult(this, await ratings.GetForOrderAsync(GetCurrentUserId(), businessId, orderId, ct))
                : this.Forbidden("Your account is not linked to a business.");

        // PUT /api/ratings/orders/{orderId}/farms/{farmerId}  – { stars, comment? }; creates or changes the rating
        [HttpPut("orders/{orderId:int}/farms/{farmerId:int}")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> Rate(int orderId, int farmerId, [FromBody] RateFarmRequest req, CancellationToken ct) =>
            BusinessId() is int businessId
                ? ToActionResult(this, await ratings.RateAsync(GetCurrentUserId(), businessId, orderId, farmerId, req, ct))
                : this.Forbidden("Your account is not linked to a business.");

        // GET /api/ratings/farm?farmerId=  – the farm's own ratings (agents pass farmerId)
        [HttpGet("farm")]
        [Authorize(Roles = "Farmer,Agent")]
        public async Task<IActionResult> GetForFarm([FromQuery] int? farmerId, CancellationToken ct)
        {
            var (ownerId, error) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
            return error ?? ToActionResult(this, await ratings.GetForFarmAsync(ownerId, ct));
        }

        // POST /api/ratings/{id}/report?farmerId=  – { reason }; asks an admin to hide an unfair comment
        [HttpPost("{id:int}/report")]
        [Authorize(Roles = "Farmer,Agent")]
        public async Task<IActionResult> Report(int id, [FromQuery] int? farmerId, [FromBody] ReportRatingRequest req, CancellationToken ct)
        {
            var (ownerId, error) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
            return error ?? ToActionResult(this, await ratings.ReportAsync(GetCurrentUserId(), ownerId, id, req.Reason, ct));
        }
    }

    [ApiController]
    [Route("api/admin/rating-reports")]
    [Authorize(Roles = "Admin")]
    public class AdminRatingReportsController(IRatingService ratings) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        // GET /api/admin/rating-reports?status=Open|Kept|Hidden|All
        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] string? status, CancellationToken ct) =>
            RatingsController.ToActionResult(this, await ratings.GetReportsAsync(status, ct));

        // POST /api/admin/rating-reports/{id}/hide  – { note? }; hides the comment, the stars still count
        [HttpPost("{id:int}/hide")]
        public async Task<IActionResult> Hide(int id, [FromBody] ReviewRatingReportRequest? req, CancellationToken ct) =>
            RatingsController.ToActionResult(this, await ratings.ReviewReportAsync(GetCurrentUserId(), id, true, req?.Note, ct));

        // POST /api/admin/rating-reports/{id}/keep  – { note }; the comment stays, the farm is told why
        [HttpPost("{id:int}/keep")]
        public async Task<IActionResult> Keep(int id, [FromBody] ReviewRatingReportRequest? req, CancellationToken ct) =>
            RatingsController.ToActionResult(this, await ratings.ReviewReportAsync(GetCurrentUserId(), id, false, req?.Note, ct));
    }
}
