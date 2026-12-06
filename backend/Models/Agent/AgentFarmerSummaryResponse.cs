namespace backend.Models.Agent
{
    // GET /api/agents/farmers/{farmerId} – one assigned farmer at a glance
    public record AgentFarmerSummaryResponse(
        int FarmerId,
        string FullName,
        string FarmName,
        string District,
        string? Phone,
        string VerificationStatus,
        int ActiveBatchesCount,
        int LowSeedCount,
        int OrdersToConfirmCount,
        NextHarvestDto? NextHarvest
    );

    public record NextHarvestDto(
        int BatchId,
        string BatchCode,
        string CropName,
        string Variety,
        string PredictedHarvestDate
    );
}
