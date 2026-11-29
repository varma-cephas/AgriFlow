using System.ComponentModel.DataAnnotations;

namespace backend.Models.Buyer;

public class DeliveryCheckRequest
{
    [Range(1, int.MaxValue)]
    public int ItemId { get; set; }

    [Range(typeof(decimal), "0", "79228162514264337593543950335")]
    public decimal AcceptedQty { get; set; }

    [Range(typeof(decimal), "0", "79228162514264337593543950335")]
    public decimal RejectedQty { get; set; }

    [MaxLength(300)]
    public string? RejectionReason { get; set; }

    [MaxLength(1000)]
    public string? Note { get; set; }
}
