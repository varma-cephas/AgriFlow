using System.ComponentModel.DataAnnotations;

namespace backend.Models.Agent;

public sealed class RegisterNonDigitalFarmerRequest
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(20)]
    public string? Phone { get; set; }

    [Required, RegularExpression(@"^\d{16}$", ErrorMessage = "National ID must be exactly 16 digits.")]
    public string NationalId { get; set; } = string.Empty;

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

    [Required, MaxLength(150)]
    public string FarmName { get; set; } = string.Empty;

    [Range(0.01, 100000)]
    public decimal FarmSizeHa { get; set; }

    [Required, MaxLength(200)]
    public string Crops { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Language { get; set; } = "Kinyarwanda";

    public bool Consent { get; set; }

    [Required, MaxLength(150)]
    public string ConsentPlace { get; set; } = string.Empty;
}
