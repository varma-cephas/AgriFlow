using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminSecurityService
    {
        // Alerts and counts for the last `hours` hours (1 to SecurityRules.MaxAlertHours)
        Task<SecurityOverviewDto> GetOverviewAsync(int hours, CancellationToken ct = default);

        Task<SignInAttemptPagedResponse> GetSignInsAsync(SignInAttemptQuery query, CancellationToken ct = default);
    }
}
