using System.ComponentModel.DataAnnotations;

namespace backend.Models.Ratings
{
    public enum RatingOutcome { Success, BadRequest, NotFound, Conflict, Forbidden }

    public record RatingResult<T>(RatingOutcome Outcome, string Message, T? Data = default);

    public class RateFarmRequest
    {
        [Range(1, 5)]
        public int Stars { get; set; }

        [MaxLength(300)]
        public string? Comment { get; set; }
    }

    public class ReportRatingRequest
    {
        [Required, MaxLength(300)]
        public string Reason { get; set; } = string.Empty;
    }

    public class ReviewRatingReportRequest
    {
        [MaxLength(500)]
        public string? Note { get; set; }
    }

    public class RatingDto
    {
        public int Id { get; set; }
        public int Stars { get; set; }
        public string? Comment { get; set; }
        public bool CommentHidden { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    /// <summary>One farm in a buyer's order, and whether the buyer can rate it now.</summary>
    public class RateableFarmDto
    {
        public int FarmerId { get; set; }
        public string FarmName { get; set; } = string.Empty;
        public bool CanRate { get; set; }
        /// <summary>Why rating is not possible (not checked yet, too late, edit window over), or null.</summary>
        public string? NotPossibleReason { get; set; }
        public DateTime? RateBy { get; set; }
        public RatingDto? Rating { get; set; }
    }

    public class FarmRatingItemDto : RatingDto
    {
        public string OrderNumber { get; set; } = string.Empty;
        public string Buyer { get; set; } = string.Empty;
        public string? ReportStatus { get; set; }
        public string? ReviewNote { get; set; }
    }

    /// <summary>A farm's own view of its ratings.</summary>
    public class FarmRatingsDto
    {
        public decimal? Average { get; set; }
        public int Count { get; set; }
        public bool ShownToBuyers { get; set; }
        public int MinRatingsToShow { get; set; }
        public List<FarmRatingItemDto> Items { get; set; } = [];
    }

    public class AdminRatingReportDto : FarmRatingItemDto
    {
        public string FarmName { get; set; } = string.Empty;
        public string? ReportReason { get; set; }
        public DateTime? ReportedAt { get; set; }
        public string? ReviewedBy { get; set; }
        public DateTime? ReviewedAt { get; set; }
    }

    public class AdminRatingReportListResponse
    {
        public List<AdminRatingReportDto> Items { get; set; } = [];
        public int OpenCount { get; set; }
    }
}
