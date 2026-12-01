using System.ComponentModel.DataAnnotations;

namespace backend.Models.Auth
{
    public record ForgotPasswordRequest(
        [Required, EmailAddress, MaxLength(256)] string Email
    );

    public record ResetPasswordRequest(
        [Required, EmailAddress, MaxLength(256)] string Email,
        [Required, StringLength(6, MinimumLength = 6)] string Otp,
        [Required, MinLength(8), MaxLength(100)] string NewPassword
    );
}
