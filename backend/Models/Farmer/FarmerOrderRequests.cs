using System.ComponentModel.DataAnnotations;

namespace backend.Models.Farmer;

public class ConfirmFarmerOrderRequest
{
    [Range(typeof(decimal), "0.01", "79228162514264337593543950335")]
    public decimal QuantityToSupply { get; set; }

    [Required]
    public DateTime? DeliveryDate { get; set; }
}

public class DispatchFarmerOrderRequest
{
    [MaxLength(100)]
    public string? VehicleInfo { get; set; }
}

public class CancelFarmerOrderRequest
{
    [Required, MaxLength(500)]
    public string? Reason { get; set; }
}
