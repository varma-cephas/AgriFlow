using backend.Services.Interfaces;
using Microsoft.AspNetCore.DataProtection;
using OtpNet;
using System.Security.Cryptography;
using System.Text.Json;

namespace backend.Services
{
    public class TotpMfaService(IDataProtectionProvider dataProtectionProvider) : ITotpMfaService
    {
        private const string Issuer = "AgriFlow";
        private readonly IDataProtector _protector =
            dataProtectionProvider.CreateProtector("AgriFlow.Auth.TotpSecret.v1");

        public (string PlainBase32Secret, string EncryptedSecret, string OtpAuthUri) GenerateSetupPayload(string userEmail)
        {
            var secretBytes = KeyGeneration.GenerateRandomKey(20);
            var base32Secret = Base32Encoding.ToString(secretBytes);
            var encryptedSecret = _protector.Protect(base32Secret);
            var otpAuthUri = new OtpUri(OtpType.Totp, base32Secret, userEmail, Issuer).ToString();

            return (base32Secret, encryptedSecret, otpAuthUri);
        }

        public bool VerifyCode(string encryptedSecret, string code)
        {
            if (string.IsNullOrWhiteSpace(encryptedSecret) || string.IsNullOrWhiteSpace(code))
                return false;

            var cleanCode = code.Trim().Replace(" ", "");
            if (cleanCode.Length != 6 || !cleanCode.All(char.IsDigit))
                return false;

            try
            {
                var base32Secret = _protector.Unprotect(encryptedSecret);
                var secretBytes = Base32Encoding.ToBytes(base32Secret);
                var totp = new Totp(secretBytes, step: 30, mode: OtpHashMode.Sha1, totpSize: 6);

                return totp.VerifyTotp(cleanCode, out _, VerificationWindow.RfcSpecifiedNetworkDelay);
            }
            catch
            {
                return false;
            }
        }

        public (List<string> PlainCodes, string HashedJson) GenerateRecoveryCodes(int count = 8)
        {
            var plainCodes = new List<string>(count);
            var hashedCodes = new List<string>(count);

            for (var i = 0; i < count; i++)
            {
                var part1 = RandomNumberGenerator.GetHexString(4).ToUpperInvariant();
                var part2 = RandomNumberGenerator.GetHexString(4).ToUpperInvariant();
                var plain = $"{part1}-{part2}";

                plainCodes.Add(plain);
                hashedCodes.Add(BCrypt.Net.BCrypt.HashPassword(plain));
            }

            return (plainCodes, JsonSerializer.Serialize(hashedCodes));
        }

        public bool TryConsumeRecoveryCode(string? hashedJson, string submittedCode, out string? updatedHashedJson)
        {
            updatedHashedJson = hashedJson;
            if (string.IsNullOrWhiteSpace(hashedJson) || string.IsNullOrWhiteSpace(submittedCode))
                return false;

            var normalized = submittedCode.Trim().ToUpperInvariant();
            var hashes = JsonSerializer.Deserialize<List<string>>(hashedJson) ?? [];

            var matchIndex = hashes.FindIndex(h => BCrypt.Net.BCrypt.Verify(normalized, h));
            if (matchIndex < 0)
                return false;

            hashes.RemoveAt(matchIndex);
            updatedHashedJson = JsonSerializer.Serialize(hashes);
            return true;
        }
    }
}
