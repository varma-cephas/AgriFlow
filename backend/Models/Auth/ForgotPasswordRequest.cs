using System.ComponentModel.DataAnnotations;

namespace backend.Models.Auth
{
    public record ForgotPasswordRequest(
        [Required, EmailAddress, MaxLength(256)] string Email
    );

    public record ResetPasswordWithMfaRequest(
        [Required, EmailAddress] string Email,
        [Required, StringLength(16, MinimumLength = 6)] string Code,
        [Required, MinLength(8)] string NewPassword
    );
}
