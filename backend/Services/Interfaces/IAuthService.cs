using backend.Models.Auth;

namespace backend.Services.Interfaces
{
    public interface IAuthService
    {
        Task<(RegistrationOutcome Outcome, string Message, LoginChallengeResponse? Challenge)> RegisterFarmerAsync(RegisterFarmerRequest req, CancellationToken ct = default);
        Task<(RegistrationOutcome Outcome, string Message, LoginChallengeResponse? Challenge)> RegisterBuyerAsync(RegisterBuyerRequest req, CancellationToken ct = default);
        Task<(bool Success, string Message, LoginChallengeResponse? Data)> LoginAsync(LoginRequest req, CancellationToken ct = default);
        Task<(bool Success, string Message)> ChangeInitialPasswordAsync(int userId, string newPassword, CancellationToken ct = default);
        Task<(bool Success, string Message, MfaSetupResponse? Data)> BeginMfaSetupAsync(int userId, CancellationToken ct = default);
        Task<(bool Success, string Message, MfaConfirmSuccessResponse? Data)> ConfirmMfaSetupAsync(int userId, string code, CancellationToken ct = default);
        Task<(bool Success, string Message, AuthResponse? Data)> VerifyMfaAndSignInAsync(VerifyMfaRequest req, CancellationToken ct = default);
        Task<(bool Success, string Message)> ResetPasswordWithMfaAsync(ResetPasswordWithMfaRequest req, CancellationToken ct = default);
        Task<object?> GetCurrentUserProfileAsync(int userId, CancellationToken ct = default);
    }
}
