using backend.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;

namespace tests.Unit
{
    public class NationalIdMaskingTests
    {
        private static NationalIdProtector CreateProtector(string hmacKey = "unit-test-hmac-secret-key-32-chars!!") =>
            new(DataProtectionProvider.Create("AgriFlow.Tests"),
                new ConfigurationBuilder()
                    .AddInMemoryCollection(new Dictionary<string, string?> { ["NationalId:HmacKey"] = hmacKey })
                    .Build());

        [Theory]
        [InlineData("1199880012345612", "1 1998 8 ••••••• 12")]
        [InlineData("1 1998 8 0012345 6 12", "1 1998 8 ••••••• 12")]
        [InlineData("1-1998-8-0012345-6-12", "1 1998 8 ••••••• 12")]
        public void Mask_ShowsOnlyYearGenderAndLastTwoDigits(string input, string expected)
        {
            var (_, _, masked) = CreateProtector().Protect(input);

            Assert.Equal(expected, masked);
            Assert.DoesNotContain("0012345", masked);
        }

        [Theory]
        [InlineData("119988001234561")]     // 15 digits
        [InlineData("11998800123456123")]   // 17 digits
        [InlineData("")]
        public void Protect_RejectsAnIdThatIsNot16Digits(string input) =>
            Assert.Throws<ArgumentException>(() => CreateProtector().Protect(input));

        [Fact]
        public void Encrypted_RoundTrips_AndHashDependsOnTheHmacKey()
        {
            var protector = CreateProtector();
            var (encrypted, hash, _) = protector.Protect("1199880012345612");

            Assert.Equal("1199880012345612", protector.Unprotect(encrypted));

            var (_, otherKeyHash, _) = CreateProtector("a-different-hmac-key-of-32-chars-plus").Protect("1199880012345612");
            Assert.NotEqual(hash, otherKeyHash);
        }
    }
}
