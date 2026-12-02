using System.ComponentModel.DataAnnotations;

namespace backend.Models.Auth
{
    public record AuthResponse(
        string Token,
        int UserId,
        string FullName,
        string Email,
        string Role,
        string VerificationStatus,
        int? BuyerBusinessId
    );

    public record LoginChallengeResponse(
        bool RequiresMfa,
        bool RequiresMfaSetup,
        bool RequiresPasswordChange,
        string MfaToken,
        string Email,
        string Role,
        string Message
    );

    public record ChangeInitialPasswordRequest(
    [Required, MinLength(8)] string NewPassword
    );

    public record MfaSetupResponse(
    string Secret,
    string OtpAuthUri,
    string Issuer,
    string AccountName
    );

    public record ConfirmMfaRequest(
        [Required, StringLength(6, MinimumLength = 6)] string Code
    );

    public record MfaConfirmSuccessResponse(
        AuthResponse Auth,
        List<string> RecoveryCodes
    );

    public record VerifyMfaRequest(
        [Required] string MfaToken,
        [Required, StringLength(16, MinimumLength = 6)] string Code
    );

}
