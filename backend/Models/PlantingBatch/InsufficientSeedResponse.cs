namespace backend.Models.PlantingBatch
{
    public class InsufficientSeedResponse
    {
        public string Code { get; set; } = "INSUFFICIENT_SEED";
        public string Message { get; set; } = string.Empty;
        public decimal AvailableQuantity { get; set; }
        public decimal RequestedQuantity { get; set; }
        public decimal Shortfall { get; set; }
    }
}
