using backend.Data.Entities;

namespace backend.Services.Interfaces
{
    public interface ITokenService
    {
        string GenerateToken(AppUser user, string verificationStatus);
        string GenerateMfaPreAuthToken(AppUser user, bool isEnrollment);
        int? ValidateMfaPreAuthToken(string token, string expectedPurpose);
    }
}
