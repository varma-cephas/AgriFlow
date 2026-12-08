using backend.Data.Entities;
using backend.Services.Interfaces;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;

namespace backend.Services
{
    public class JwtTokenService(IConfiguration config) : ITokenService
    {
        public string GenerateToken(AppUser user, string verificationStatus)
        {
            var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Role, user.Role),
            new("verification_status", verificationStatus),
            new("amr", "mfa"),
            new(ActiveAccountCheck.SessionVersionClaim, user.SessionVersion.ToString())
        };

            if (user.BuyerBusinessId.HasValue)
                claims.Add(new Claim("buyer_business_id", user.BuyerBusinessId.Value.ToString()));

            return BuildJwt(claims, DateTime.UtcNow.AddHours(8));
        }

        public string GenerateMfaPreAuthToken(AppUser user, bool isEnrollment)
        {
            var purpose = isEnrollment ? "mfa_setup" : "mfa_verify";
            var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new("token_use", "mfa_preauth"),
            new("mfa_purpose", purpose)
        };

            return BuildJwt(claims, DateTime.UtcNow.AddMinutes(5));
        }

        public int? ValidateMfaPreAuthToken(string token, string expectedPurpose)
        {
            try
            {
                var handler = new JwtSecurityTokenHandler();
                var key = Encoding.UTF8.GetBytes(config["Jwt:Key"]!);

                var principal = handler.ValidateToken(token, new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = config["Jwt:Issuer"],
                    ValidAudience = config["Jwt:Audience"],
                    IssuerSigningKey = new SymmetricSecurityKey(key),
                    ClockSkew = TimeSpan.FromSeconds(15)
                }, out _);

                var tokenUse = principal.FindFirstValue("token_use");
                var purpose = principal.FindFirstValue("mfa_purpose");
                var rawId = principal.FindFirstValue(ClaimTypes.NameIdentifier);

                if (tokenUse != "mfa_preauth" || purpose != expectedPurpose)
                    return null;

                return int.TryParse(rawId, out var userId) ? userId : null;
            }
            catch
            {
                return null;
            }
        }

        private string BuildJwt(IEnumerable<Claim> claims, DateTime expiresUtc)
        {
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"]!));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: config["Jwt:Issuer"],
                audience: config["Jwt:Audience"],
                claims: claims,
                expires: expiresUtc,
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
