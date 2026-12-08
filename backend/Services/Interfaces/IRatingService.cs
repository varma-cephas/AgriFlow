using backend.Models.Ratings;

namespace backend.Services.Interfaces
{
    public interface IRatingService
    {
        // Buyer
        Task<RatingResult<List<RateableFarmDto>>> GetForOrderAsync(int buyerUserId, int businessId, int orderId, CancellationToken ct = default);

        Task<RatingResult<RateableFarmDto>> RateAsync(int buyerUserId, int businessId, int orderId, int farmerId, RateFarmRequest req, CancellationToken ct = default);

        // Farm (or its agent)
        Task<RatingResult<FarmRatingsDto>> GetForFarmAsync(int farmerId, CancellationToken ct = default);

        Task<RatingResult<FarmRatingItemDto>> ReportAsync(int actorUserId, int farmerId, int ratingId, string reason, CancellationToken ct = default);

        // Admin
        Task<RatingResult<AdminRatingReportListResponse>> GetReportsAsync(string? status, CancellationToken ct = default);

        Task<RatingResult<AdminRatingReportDto>> ReviewReportAsync(int adminId, int ratingId, bool hide, string? note, CancellationToken ct = default);
    }
}
