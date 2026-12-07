using backend.Models.Auth;

namespace backend.Services.Interfaces
{
    public interface IVerificationResubmitService
    {
        Task<(RegistrationOutcome Outcome, string Message, ResubmitVerificationResponse? Data)> ResubmitFarmAsync(
            int farmerUserId, ResubmitFarmRequest req, CancellationToken ct = default);

        Task<(RegistrationOutcome Outcome, string Message, ResubmitVerificationResponse? Data)> ResubmitBusinessAsync(
            int buyerUserId, ResubmitBusinessRequest req, CancellationToken ct = default);
    }
}
