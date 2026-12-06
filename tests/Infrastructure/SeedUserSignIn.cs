using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Auth;
using OtpNet;

namespace tests.Infrastructure
{
    /// <summary>
    /// Signs a seed user in through the real flow: password → (first time) authenticator
    /// enrolment → 6-digit TOTP code generated with Otp.NET from the returned secret → full token.
    /// Tokens are kept per email, so each user only goes through the flow once per run.
    /// </summary>
    public sealed class SeedUserSignIn(SqlApiFactory factory)
    {
        public const string Password = "Test@1234";

        private readonly ConcurrentDictionary<string, string> _tokens = new(StringComparer.OrdinalIgnoreCase);
        private readonly ConcurrentDictionary<string, string> _secrets = new(StringComparer.OrdinalIgnoreCase);
        private readonly SemaphoreSlim _lock = new(1, 1);

        /// <summary>An HttpClient carrying the user's full (MFA) token.</summary>
        public async Task<HttpClient> ClientForAsync(string email)
        {
            var client = factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await TokenForAsync(email));
            return client;
        }

        public async Task<string> TokenForAsync(string email)
        {
            if (_tokens.TryGetValue(email, out var cached))
                return cached;

            await _lock.WaitAsync();
            try
            {
                if (_tokens.TryGetValue(email, out cached))
                    return cached;

                var token = await SignInAsync(email);
                _tokens[email] = token;
                return token;
            }
            finally
            {
                _lock.Release();
            }
        }

        /// <summary>Password step only: returns the pre-MFA challenge (its token must not open the API).</summary>
        public async Task<LoginChallengeResponse> PasswordOnlyAsync(string email)
        {
            var client = factory.CreateClient();
            var response = await PostAuthAsync(client, "/api/auth/login", new LoginRequest { Email = email, Password = Password });
            Assert.True(response.IsSuccessStatusCode, $"Login for {email} returned {(int)response.StatusCode}.");
            return (await response.Content.ReadFromJsonAsync<LoginChallengeResponse>())!;
        }

        private async Task<string> SignInAsync(string email)
        {
            var challenge = await PasswordOnlyAsync(email);
            var client = factory.CreateClient();

            if (challenge.RequiresMfaSetup)
            {
                client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", challenge.MfaToken);

                var setup = await PostAuthAsync(client, "/api/auth/mfa/setup", null);
                Assert.True(setup.IsSuccessStatusCode, $"MFA setup for {email} returned {(int)setup.StatusCode}.");
                var secret = (await setup.Content.ReadFromJsonAsync<MfaSetupResponse>())!.Secret;
                _secrets[email] = secret;

                var confirm = await PostAuthAsync(client, "/api/auth/mfa/confirm", new ConfirmMfaRequest(CodeFor(secret)));
                Assert.True(confirm.IsSuccessStatusCode, $"MFA confirm for {email} returned {(int)confirm.StatusCode}.");
                return (await confirm.Content.ReadFromJsonAsync<MfaConfirmSuccessResponse>())!.Auth.Token;
            }

            // Already enrolled earlier in this run (e.g. by another helper instance)
            Assert.True(_secrets.TryGetValue(email, out var knownSecret), $"{email} already has an authenticator this test run doesn't know.");
            var verify = await PostAuthAsync(client, "/api/auth/mfa/verify", new VerifyMfaRequest(challenge.MfaToken, CodeFor(knownSecret!)));
            Assert.True(verify.IsSuccessStatusCode, $"MFA verify for {email} returned {(int)verify.StatusCode}.");
            return (await verify.Content.ReadFromJsonAsync<AuthResponse>())!.Token;
        }

        private static string CodeFor(string base32Secret) =>
            new Totp(Base32Encoding.ToBytes(base32Secret)).ComputeTotp(DateTime.UtcNow);

        // The auth endpoints allow 10 requests a minute (Program.cs, policy "auth").
        // When the window is full, wait for it to reset instead of failing the test.
        public static async Task<HttpResponseMessage> PostAuthAsync(HttpClient client, string url, object? body)
        {
            for (var attempt = 0; ; attempt++)
            {
                var response = body is null
                    ? await client.PostAsync(url, null)
                    : await client.PostAsJsonAsync(url, body);

                if (response.StatusCode != HttpStatusCode.TooManyRequests || attempt >= 2)
                    return response;

                var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(61);
                await Task.Delay(wait);
            }
        }
    }
}
