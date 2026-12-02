using backend.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;

namespace tests.Unit
{
    public class SecurityServicesTests
    {
        [Fact]
        public void NationalIdProtector_MasksAndHashesConsistently_WithoutExposingRawDigits()
        {
            var dp = DataProtectionProvider.Create("AgriFlow.Tests");
            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Jwt:Key"] = "unit-test-jwt-secret-key-at-least-32-chars!!",
                    ["Security:NationalIdHmacKey"] = "unit-test-hmac-secret-key-32-chars!!"
                })
                .Build();

            var protector = new NationalIdProtector(dp, config);
            var rawNid = "1199580012345678";

            var (encrypted, hash1, masked) = protector.Protect(rawNid);
            var (_, hash2, _) = protector.Protect("1 1995 80012345 6 78");

            Assert.NotEmpty(encrypted);
            Assert.Equal(hash1, hash2);
            Assert.Equal("1 1995 8 ••••••• 78", masked);
            Assert.DoesNotContain("00123456", masked);
        }

        [Fact]
        public void TotpMfaService_GeneratesValidSetupPayload_AndConsumesSingleUseRecoveryCode()
        {
            var dp = DataProtectionProvider.Create("AgriFlow.Tests");
            var totp = new TotpMfaService(dp);

            var (secret, encrypted, uri) = totp.GenerateSetupPayload("agent@agriflow.test");
            Assert.False(string.IsNullOrWhiteSpace(secret));
            Assert.NotEqual(secret, encrypted);
            Assert.Contains("otpauth://totp/AgriFlow:agent%40agriflow.test", uri);

            var (codes, hashedJson) = totp.GenerateRecoveryCodes();
            Assert.Equal(8, codes.Count);

            var firstUse = totp.TryConsumeRecoveryCode(hashedJson, codes[0], out var updatedJson);
            var secondUse = totp.TryConsumeRecoveryCode(updatedJson, codes[0], out _);

            Assert.True(firstUse);
            Assert.False(secondUse);
        }
    }
}
