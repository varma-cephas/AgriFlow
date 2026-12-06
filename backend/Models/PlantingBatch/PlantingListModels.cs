namespace backend.Models.PlantingBatch
{
    public class PlantingCounts
    {
        public int Active { get; set; }
        public int ReadyToHarvest { get; set; }
        public int Harvested { get; set; }
        public int All { get; set; }
    }

    public class PlantingListItem
    {
        public int BatchId { get; set; }
        public string BatchCode { get; set; } = string.Empty;
        public string? FieldName { get; set; }
        public string CropName { get; set; } = string.Empty;
        public string Variety { get; set; } = string.Empty;
        public string SeedUnit { get; set; } = string.Empty;
        public decimal QuantityPlanted { get; set; }
        public DateOnly PlantingDate { get; set; }
        public DateOnly PredictedHarvestDate { get; set; }
        public int DaysRemaining { get; set; }
        public string Status { get; set; } = string.Empty;
        public string? Grade { get; set; }
        public string? ListingCode { get; set; }
        public decimal? ActualYield { get; set; }
        public string? YieldUnit { get; set; }
        public DateOnly? HarvestDate { get; set; }
        public string? ListingStatus { get; set; }
        public string? ListingUnit { get; set; }
        public decimal? EstimatedQty { get; set; }
        public decimal ReservedQty { get; set; }
    }

    public class PlantingListResponse
    {
        public PlantingCounts Counts { get; set; } = new();
        public List<PlantingListItem> Items { get; set; } = [];
    }

    public class PlantingListingSummary
    {
        public int ListingId { get; set; }
        public string ListingCode { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string Grade { get; set; } = string.Empty;
        public string Unit { get; set; } = string.Empty;
        public decimal PricePerUnit { get; set; }
        public decimal MinOrderQty { get; set; }
        public decimal? EstimatedQty { get; set; }
        public decimal ReservedQty { get; set; }
        public decimal AvailableQty { get; set; }
    }

    public class PlantingReservationItem
    {
        public int OrderItemId { get; set; }
        public string OrderNumber { get; set; } = string.Empty;
        public string BuyerBusinessName { get; set; } = string.Empty;
        public decimal Qty { get; set; }
        public DateTime? ReservedAt { get; set; }
    }

    public class PlantingDetailResponse
    {
        public PlantingListItem Batch { get; set; } = new();
        public decimal? AreaHa { get; set; }
        public PlantingListingSummary? Listing { get; set; }
        public List<PlantingReservationItem> Reservations { get; set; } = [];
    }
}
