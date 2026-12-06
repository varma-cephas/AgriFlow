namespace backend.Models.PlantingBatch
{
    public class RecordPlantingResponse
    {
        public int BatchId { get; set; }
        public string BatchCode { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }

        public int ListingId { get; set; }
        public string ListingCode { get; set; } = string.Empty;
        public string ListingStatus { get; set; } = string.Empty;
        public bool IsListingHidden { get; set; }
        public string? UnverifiedFarmNote { get; set; }

        public int CropId { get; set; }
        public string CropName { get; set; } = string.Empty;
        public string CropVariety { get; set; } = string.Empty;
        public int MaturityDays { get; set; }
        public DateOnly PlantingDate { get; set; }
        public DateOnly PredictedHarvestDate { get; set; }

        public decimal QuantityPlanted { get; set; }
        public decimal RemainingQuantity { get; set; }
        public bool LowStock { get; set; }

        public decimal? AreaHa { get; set; }
        public string? FieldName { get; set; }
    }
}
