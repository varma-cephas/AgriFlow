namespace AgriFlow_v2.Model.SeedStock
{
    public sealed class SeedStockRequest
    {
        public int? CropId { get; set; }
        public string? Crop { get; set; }
        public string? Variety { get; set; }
        public decimal? Quantity { get; set; }
        public string? Unit { get; set; }
        public string? Supplier { get; set; }
    }

    public sealed class SeedStockResponse
    {
        public int Id { get; set; }
        public int FarmerId { get; set; }
        public int CropId { get; set; }
        public string CropName { get; set; } = string.Empty;
        public string Variety { get; set; } = string.Empty;
        public string? Supplier { get; set; }
        public decimal Quantity { get; set; }
        public string Unit { get; set; } = "kg";
        public DateTime LastUpdated { get; set; }
        public int BatchesCount { get; set; }
        public bool LowStock { get; set; }
    }
<<<<<<< HEAD
=======

    public sealed class SeedStockDeleteConflict
    {
        public string Message { get; set; } = string.Empty;
        public int BatchesCount { get; set; }
    }

    public sealed class SeedStockDeleteResponse
    {
        public int Id { get; set; }
        public string Message { get; set; } = string.Empty;
    }
>>>>>>> 5ce7518 (FT(AGRI-15): add SeedStockController endpoints and DTOs)
}
