using System.ComponentModel.DataAnnotations;

namespace backend.Models.Auth
{
    // Corrected farm details sent after a rejection. Same limits as RegisterFarmerRequest.
    public class ResubmitFarmRequest
    {
        [Required, MaxLength(150)]
        public string FarmName { get; set; } = string.Empty;

        // Leave empty to keep the National ID already on file
        [RegularExpression(@"^\d{16}$", ErrorMessage = "National ID must be exactly 16 digits.")]
        public string? NationalId { get; set; }

        [Required, MaxLength(30)]
        public string LandUpi { get; set; } = string.Empty;

        [Required, MaxLength(40)]
        public string Province { get; set; } = string.Empty;

        [Required, MaxLength(60)]
        public string District { get; set; } = string.Empty;

        [Required, MaxLength(60)]
        public string Sector { get; set; } = string.Empty;

        [Required, MaxLength(60)]
        public string Cell { get; set; } = string.Empty;

        [Required, MaxLength(60)]
        public string Village { get; set; } = string.Empty;

        [Required, MaxLength(200)]
        public string MainCrops { get; set; } = string.Empty;

        [Range(0.01, 100000)]
        public decimal? FarmSizeHa { get; set; }
    }

    // Corrected business details sent after a rejection. Same limits as RegisterBuyerRequest.
    public class ResubmitBusinessRequest
    {
        [Required, MaxLength(150)]
        public string BusinessName { get; set; } = string.Empty;

        [Required, RegularExpression("^(Supermarket|Hotel|Restaurant|School|Hospital|Processor|Exporter|Other)$",
            ErrorMessage = "Invalid business type.")]
        public string BusinessType { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string RdbCompanyCode { get; set; } = string.Empty;

        [Required, MaxLength(250)]
        public string Address { get; set; } = string.Empty;

        [Required, MaxLength(80)]
        public string City { get; set; } = string.Empty;
    }

    public record ResubmitVerificationResponse(string VerificationStatus, int RejectionCount, int MaxRejections, string Message);
}
