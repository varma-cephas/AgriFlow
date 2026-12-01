using System.ComponentModel.DataAnnotations;

namespace backend.Models.Farmer;

public sealed class UpdateListingTermsRequest
{
    [Range(typeof(decimal), "0.01", "9999999999.99")]
    public decimal Price { get; set; }

    [Range(typeof(decimal), "0.01", "99999999.99")]
    public decimal MinimumOrder { get; set; }

    [Required, MaxLength(20)]
    public string Unit { get; set; } = string.Empty;

    [Required, RegularExpression("^[ABCabc]$", ErrorMessage = "Grade must be A, B, or C.")]
    public string Grade { get; set; } = string.Empty;
}
