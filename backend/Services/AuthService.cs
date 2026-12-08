using backend.Data;
using backend.Data.Entities;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class AuthService(
        AppDbContext db,
        INationalIdProtector nidProtector,
        ITotpMfaService totpService,
        ITokenService tokenService,
        IAuditLogService audit,
        INotificationService notifications,
        ILoginGuard loginGuard) : IAuthService
    {
        // Checked when the email has no account, so a wrong email takes as long as a wrong password
        private static readonly string DummyHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString());

        public async Task<(RegistrationOutcome Outcome, string Message, LoginChallengeResponse? Challenge)> RegisterFarmerAsync(
            RegisterFarmerRequest req, CancellationToken ct = default)
        {
            if (!req.AcceptPrivacyPolicy)
                return (RegistrationOutcome.Invalid, "Accept the privacy notice to create an account.", null);

            var email = req.Email.Trim().ToLowerInvariant();
            var cleanUpi = req.LandUpi.Trim();

            if (await db.Users.AnyAsync(u => u.Email == email, ct))
                return (RegistrationOutcome.Conflict, "An account with this email already exists.", null);

            byte[] encrypted, hash;
            string masked;
            try
            {
                (encrypted, hash, masked) = nidProtector.Protect(req.NationalId);
            }
            catch (ArgumentException ex)
            {
                return (RegistrationOutcome.Invalid, ex.Message, null);
            }

            if (await db.FarmerProfiles.AnyAsync(f => f.NationalIdHash == hash, ct))
                return (RegistrationOutcome.Conflict, "This National ID is already registered to another farmer.", null);

            if (await db.FarmerProfiles.AnyAsync(f => f.LandUpi == cleanUpi, ct))
                return (RegistrationOutcome.Conflict, "This Land UPI is already registered.", null);

            AppUser user;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            try
            {
                user = new AppUser
                {
                    FullName = req.FullName.Trim(),
                    Email = email,
                    Phone = req.Phone.Trim(),
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password),
                    Role = "Farmer",
                    IsActive = true,
                    IsMfaEnabled = false,
                    PrivacyPolicyVersion = PrivacyRules.CurrentVersion,
                    PrivacyAcceptedAt = DateTime.UtcNow
                };

                db.Users.Add(user);
                await db.SaveChangesAsync(ct);

                db.FarmerProfiles.Add(new FarmerProfile
                {
                    UserId = user.Id,
                    FarmName = req.FarmName.Trim(),
                    NationalIdEncrypted = encrypted,
                    NationalIdHash = hash,
                    NationalIdMasked = masked,
                    LandUpi = cleanUpi,
                    Province = req.Province.Trim(),
                    District = req.District.Trim(),
                    Sector = req.Sector.Trim(),
                    Cell = req.Cell.Trim(),
                    Village = req.Village.Trim(),
                    MainCrops = req.MainCrops.Trim(),
                    FarmSizeHa = req.FarmSizeHa,
                    CooperativeName = req.CooperativeName?.Trim(),
                    CooperativeMemberNo = req.CooperativeMemberNo?.Trim(),
                    PreferredLanguage = req.PreferredLanguage.Trim(),
                    VerificationStatus = "Unverified"
                });

                audit.Add(user.Id, "FarmerProfile", user.Id.ToString(), "Registered farmer account", $"{req.FarmName.Trim()} ({req.District.Trim()}, {req.Sector.Trim()})");
                await notifications.NotifyAdminsAsync("FarmRegistered", $"New farm to verify: {req.FarmName.Trim()}",
                    $"{req.District.Trim()}, {req.Sector.Trim()}.", "/admin/verification/farms", ct);

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                await tx.RollbackAsync(ct);
                return (RegistrationOutcome.Conflict, "Duplicate email, National ID, or Land UPI detected.", null);
            }

            var setupToken = tokenService.GenerateMfaPreAuthToken(user, isEnrollment: true);
            var challenge = new LoginChallengeResponse(
                RequiresMfa: false,
                RequiresMfaSetup: true,
                RequiresPasswordChange: false,
                MfaToken: setupToken,
                Email: user.Email!,
                Role: user.Role,
                Message: "Registration successful. Set up your authenticator app to finish signing in."
            );

            return (RegistrationOutcome.Success, "Registration successful.", challenge);
        }

        public async Task<(RegistrationOutcome Outcome, string Message, LoginChallengeResponse? Challenge)> RegisterBuyerAsync(
            RegisterBuyerRequest req, CancellationToken ct = default)
        {
            if (!req.AcceptPrivacyPolicy)
                return (RegistrationOutcome.Invalid, "Accept the privacy notice to create an account.", null);

            var email = req.Email.Trim().ToLowerInvariant();
            var cleanRdb = req.RdbCompanyCode.Trim().ToUpperInvariant();

            if (await db.Users.AnyAsync(u => u.Email == email, ct))
                return (RegistrationOutcome.Conflict, "An account with this email already exists.", null);

            if (await db.BuyerBusinesses.AnyAsync(b => b.RdbCompanyCode == cleanRdb, ct))
                return (RegistrationOutcome.Conflict, "This RDB Company Code is already registered.", null);

            AppUser user;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            try
            {
                var business = new BuyerBusiness
                {
                    Name = req.BusinessName.Trim(),
                    BusinessType = req.BusinessType,
                    RdbCompanyCode = cleanRdb,
                    Address = req.Address.Trim(),
                    City = req.City.Trim(),
                    Phone = req.Phone.Trim(),
                    VerificationStatus = "Pending"
                };

                db.BuyerBusinesses.Add(business);
                await db.SaveChangesAsync(ct);

                user = new AppUser
                {
                    FullName = req.FullName.Trim(),
                    Email = email,
                    Phone = req.Phone.Trim(),
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password),
                    Role = "Buyer",
                    IsActive = true,
                    IsMfaEnabled = false,
                    BuyerBusinessId = business.Id,
                    JobTitle = req.JobTitle?.Trim(),
                    PrivacyPolicyVersion = PrivacyRules.CurrentVersion,
                    PrivacyAcceptedAt = DateTime.UtcNow
                };

                db.Users.Add(user);
                await db.SaveChangesAsync(ct);

                audit.Add(user.Id, "BuyerBusiness", business.Id.ToString(), "Registered buyer business", $"{business.Name} ({business.BusinessType} · RDB {business.RdbCompanyCode})");
                await notifications.NotifyAdminsAsync("BusinessRegistered", $"New business to verify: {business.Name}",
                    $"{business.BusinessType} · RDB {business.RdbCompanyCode}.", "/admin/verification/businesses", ct);

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                await tx.RollbackAsync(ct);
                return (RegistrationOutcome.Conflict, "Duplicate email or RDB Company Code detected.", null);
            }

            var setupToken = tokenService.GenerateMfaPreAuthToken(user, isEnrollment: true);
            var challenge = new LoginChallengeResponse(
                RequiresMfa: false,
                RequiresMfaSetup: true,
                RequiresPasswordChange: false,
                MfaToken: setupToken,
                Email: user.Email!,
                Role: user.Role,
                Message: "Registration successful. Set up your authenticator app to finish signing in."
            );

            return (RegistrationOutcome.Success, "Registration successful.", challenge);
        }

        public async Task<(bool Success, string Message, LoginChallengeResponse? Data)> LoginAsync(
            LoginRequest req, CancellationToken ct = default)
        {
            const string invalid = "Invalid email or password.";
            var email = req.Email.Trim().ToLowerInvariant();
            var now = DateTime.UtcNow;
            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

            if (user is null || string.IsNullOrEmpty(user.PasswordHash))
            {
                BCrypt.Net.BCrypt.Verify(req.Password, DummyHash);
                loginGuard.Record(email, user?.Id, LoginOutcome.UnknownAccount);
                await db.SaveChangesAsync(ct);
                return (false, invalid, null);
            }

            // Checked before the password, so a locked account can't keep being guessed
            if (SecurityRules.IsLocked(user.LockedUntil, now))
            {
                loginGuard.Record(email, user.Id, LoginOutcome.Locked);
                await db.SaveChangesAsync(ct);
                return (false, SecurityRules.LockedMessage(user.LockedUntil!.Value, now), null);
            }

            if (!PasswordMatches(req.Password, user.PasswordHash))
            {
                var locked = loginGuard.Fail(user, LoginOutcome.WrongPassword);
                await db.SaveChangesAsync(ct);
                return (false, locked ? SecurityRules.LockedMessage(user.LockedUntil!.Value, now) : invalid, null);
            }

            if (!user.IsActive)
            {
                loginGuard.Record(email, user.Id, LoginOutcome.Suspended);
                await db.SaveChangesAsync(ct);
                return (false, $"Account suspended: {user.SuspendedReason ?? "Contact support."}", null);
            }

            // The password was right: the run of failures ends here (the code step can start a new one)
            if (user.FailedLoginCount != 0)
            {
                user.FailedLoginCount = 0;
                await db.SaveChangesAsync(ct);
            }

            // Mandatory MFA: un-enrolled users enter initial setup; admin-provisioned staff also replace their temporary password
            var requiresPasswordChange = user.MustChangePassword;
            if (!user.IsMfaEnabled || string.IsNullOrWhiteSpace(user.TotpSecretEncrypted))
            {
                var setupToken = tokenService.GenerateMfaPreAuthToken(user, isEnrollment: true);

                return (
                    true,
                    requiresPasswordChange
                        ? "Initial password update and authenticator setup required."
                        : "Authenticator setup required.",
                    new LoginChallengeResponse(
                        RequiresMfa: false,
                        RequiresMfaSetup: true,
                        RequiresPasswordChange: requiresPasswordChange,
                        MfaToken: setupToken,
                        Email: user.Email!,
                        Role: user.Role,
                        Message: requiresPasswordChange
                            ? "Set a permanent password and link your authenticator app to activate your workspace."
                            : "Multi-factor authentication is mandatory. Scan the QR code with your authenticator app."
                    )
                );
            }

            // After an admin password reset: replace the temporary password, then enter the code as usual
            var verifyToken = tokenService.GenerateMfaPreAuthToken(user, isEnrollment: false);
            return (
                true,
                requiresPasswordChange ? "Password update required." : "Authenticator verification required.",
                new LoginChallengeResponse(
                    RequiresMfa: true,
                    RequiresMfaSetup: false,
                    RequiresPasswordChange: requiresPasswordChange,
                    MfaToken: verifyToken,
                    Email: user.Email!,
                    Role: user.Role,
                    Message: requiresPasswordChange
                        ? "An admin reset your password. Choose a new one, then enter the code from your authenticator app."
                        : "Enter the 6-digit code from your authenticator app."
                )
            );
        }

        // Agent-registered farmers have a random placeholder instead of a BCrypt hash: never a match
        private static bool PasswordMatches(string password, string hash)
        {
            try
            {
                return BCrypt.Net.BCrypt.Verify(password, hash);
            }
            catch (BCrypt.Net.SaltParseException)
            {
                return false;
            }
        }

        public async Task<(bool Success, string Message)> ChangeInitialPasswordAsync(
            int userId, string newPassword, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct);
            if (user is null)
                return (false, "User account not found or inactive.");

            // Only while a temporary password is in use (new staff account or admin reset)
            if (!user.MustChangePassword)
                return (false, "Your password doesn't need to be changed here. Use account settings instead.");

            if (!string.IsNullOrEmpty(user.PasswordHash) &&
                BCrypt.Net.BCrypt.Verify(newPassword, user.PasswordHash))
            {
                return (false, "Your new password must be different from your temporary password.");
            }

            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
            user.MustChangePassword = false;

            audit.Add(user.Id, "AppUser", user.Id.ToString(), "ChangedInitialPassword", $"{user.FullName} replaced their temporary password.");

            await db.SaveChangesAsync(ct);
            return (true, user.IsMfaEnabled
                ? "Password updated. Now enter the code from your authenticator app."
                : "Password updated. Now set up your authenticator app.");
        }

        public async Task<(bool Success, string Message, MfaSetupResponse? Data)> BeginMfaSetupAsync(
            int userId, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct);
            if (user is null || string.IsNullOrWhiteSpace(user.Email))
                return (false, "User account not found or inactive.", null);

            if (user.IsMfaEnabled)
                return (false, "Authenticator MFA is already enabled on this account.", null);

            var (plainSecret, encryptedSecret, otpAuthUri) = totpService.GenerateSetupPayload(user.Email);
            user.TotpSecretEncrypted = encryptedSecret;
            await db.SaveChangesAsync(ct);

            return (
                true,
                "Scan this QR code in your authenticator app.",
                new MfaSetupResponse(
                    Secret: plainSecret,
                    OtpAuthUri: otpAuthUri,
                    Issuer: "AgriFlow",
                    AccountName: user.Email
                )
            );
        }

        public async Task<(bool Success, string Message, MfaConfirmSuccessResponse? Data)> ConfirmMfaSetupAsync(
            int userId, string code, CancellationToken ct = default)
        {
            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct);

            if (user is null || string.IsNullOrWhiteSpace(user.TotpSecretEncrypted))
                return (false, "MFA setup has not been initialized.", null);

            if (user.MustChangePassword)
                return (false, "Choose a new password first.", null);

            var now = DateTime.UtcNow;
            if (SecurityRules.IsLocked(user.LockedUntil, now))
                return (false, SecurityRules.LockedMessage(user.LockedUntil!.Value, now), null);

            if (!totpService.VerifyCode(user.TotpSecretEncrypted, code))
            {
                var locked = loginGuard.Fail(user, LoginOutcome.WrongCode);
                await db.SaveChangesAsync(ct);
                return (false, locked
                    ? SecurityRules.LockedMessage(user.LockedUntil!.Value, now)
                    : "Invalid 6-digit authenticator code. Ensure your device time is synced and try again.", null);
            }

            var (plainRecoveryCodes, hashedRecoveryJson) = totpService.GenerateRecoveryCodes();

            user.IsMfaEnabled = true;
            user.MfaRecoveryCodesHash = hashedRecoveryJson;
            user.LastLoginAt = DateTime.UtcNow;
            loginGuard.Succeed(user);

            audit.Add(user.Id, "AppUser", user.Id.ToString(), "EnabledAuthenticatorMfa", $"{user.FullName} enrolled in mandatory TOTP authenticator MFA.");

            await db.SaveChangesAsync(ct);

            var status = ResolveVerificationStatus(user);
            var fullJwt = tokenService.GenerateToken(user, status);

            var auth = new AuthResponse(
                fullJwt, user.Id, user.FullName, user.Email!, user.Role, status, user.BuyerBusinessId);

            return (true, "Authenticator MFA enabled.", new MfaConfirmSuccessResponse(auth, plainRecoveryCodes));
        }

        public async Task<(bool Success, string Message, AuthResponse? Data)> VerifyMfaAndSignInAsync(
            VerifyMfaRequest req, CancellationToken ct = default)
        {
            var userId = tokenService.ValidateMfaPreAuthToken(req.MfaToken, expectedPurpose: "mfa_verify");
            if (userId is null)
                return (false, "Your MFA session has expired. Please sign in again.", null);

            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId.Value, ct);

            if (user is null || !user.IsActive)
                return (false, "User account not found or inactive.", null);

            if (!user.IsMfaEnabled || string.IsNullOrWhiteSpace(user.TotpSecretEncrypted))
                return (false, "Authenticator MFA is not configured on this account.", null);

            if (user.MustChangePassword)
                return (false, "Choose a new password first.", null);

            var now = DateTime.UtcNow;
            if (SecurityRules.IsLocked(user.LockedUntil, now))
                return (false, SecurityRules.LockedMessage(user.LockedUntil!.Value, now), null);

            var validTotp = totpService.VerifyCode(user.TotpSecretEncrypted, req.Code);
            var usedRecovery = false;

            if (!validTotp)
            {
                usedRecovery = totpService.TryConsumeRecoveryCode(
                    user.MfaRecoveryCodesHash, req.Code, out var updatedHashes);

                if (!usedRecovery)
                {
                    var locked = loginGuard.Fail(user, LoginOutcome.WrongCode);
                    await db.SaveChangesAsync(ct);
                    return (false, locked
                        ? SecurityRules.LockedMessage(user.LockedUntil!.Value, now)
                        : "Invalid authenticator or recovery code.", null);
                }

                user.MfaRecoveryCodesHash = updatedHashes;
                audit.Add(user.Id, "AppUser", user.Id.ToString(), "UsedMfaRecoveryCode", $"{user.FullName} signed in using a one-time MFA recovery code.");
            }

            user.LastLoginAt = DateTime.UtcNow;
            loginGuard.Succeed(user);
            await db.SaveChangesAsync(ct);

            var status = ResolveVerificationStatus(user);
            var token = tokenService.GenerateToken(user, status);

            return (
                true,
                usedRecovery ? "Signed in with recovery code." : "Verification successful.",
                new AuthResponse(token, user.Id, user.FullName, user.Email!, user.Role, status, user.BuyerBusinessId)
            );
        }

        public async Task<(bool Success, string Message)> ResetPasswordWithMfaAsync(
            ResetPasswordWithMfaRequest req, CancellationToken ct = default)
        {
            var normalizedEmail = req.Email.Trim().ToLowerInvariant();
            if (normalizedEmail.EndsWith(".local"))
                return (false, "Password reset is not available for agent-managed accounts.");

            var user = await db.Users
                .FirstOrDefaultAsync(u => u.Email == normalizedEmail && u.IsActive, ct);

            if (user is null || !user.IsMfaEnabled || string.IsNullOrWhiteSpace(user.TotpSecretEncrypted))
            {
                loginGuard.Record(normalizedEmail, user?.Id, LoginOutcome.UnknownAccount);
                await db.SaveChangesAsync(ct);
                return (false, "Invalid email or authenticator code.");
            }

            // The code alone resets the password, so wrong codes count towards the same lock as sign-in
            var now = DateTime.UtcNow;
            if (SecurityRules.IsLocked(user.LockedUntil, now))
            {
                loginGuard.Record(normalizedEmail, user.Id, LoginOutcome.Locked);
                await db.SaveChangesAsync(ct);
                return (false, SecurityRules.LockedMessage(user.LockedUntil!.Value, now));
            }

            var validTotp = totpService.VerifyCode(user.TotpSecretEncrypted, req.Code);
            var usedRecovery = false;

            if (!validTotp)
            {
                usedRecovery = totpService.TryConsumeRecoveryCode(
                    user.MfaRecoveryCodesHash, req.Code, out var updatedHashes);

                if (!usedRecovery)
                {
                    var locked = loginGuard.Fail(user, LoginOutcome.WrongCode);
                    await db.SaveChangesAsync(ct);
                    return (false, locked
                        ? SecurityRules.LockedMessage(user.LockedUntil!.Value, now)
                        : "Invalid authenticator or recovery code.");
                }

                user.MfaRecoveryCodesHash = updatedHashes;
                audit.Add(user.Id, "AppUser", user.Id.ToString(), "UsedMfaRecoveryCode", $"{user.FullName} reset their password using a one-time MFA recovery code.");
            }

            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
            user.MustChangePassword = false;
            user.FailedLoginCount = 0;
            user.SessionVersion++;   // sign out every device that used the old password

            audit.Add(user.Id, "AppUser", user.Id.ToString(), "ResetPassword", $"{user.FullName} reset their password using authenticator MFA.");

            await db.SaveChangesAsync(ct);
            return (true, "Your password has been reset. You can now sign in.");
        }

        public async Task<object?> GetCurrentUserProfileAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users
                .AsNoTracking()
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId, ct);

            if (user is null) return null;

            return new
            {
                user.Id,
                user.FullName,
                user.Email,
                user.Phone,
                user.Role,
                user.IsActive,
                user.IsMfaEnabled,
                user.JobTitle,
                VerificationStatus = ResolveVerificationStatus(user),
                // True until the user accepts the current privacy notice; the app asks after sign-in
                PrivacyAcceptanceNeeded = user.PrivacyPolicyVersion != PrivacyRules.CurrentVersion,
                FarmerProfile = user.FarmerProfile is null ? null : new
                {
                    user.FarmerProfile.FarmName,
                    user.FarmerProfile.LandUpi,
                    user.FarmerProfile.Province,
                    user.FarmerProfile.District,
                    user.FarmerProfile.Sector,
                    user.FarmerProfile.Cell,
                    user.FarmerProfile.Village,
                    user.FarmerProfile.MainCrops,
                    user.FarmerProfile.FarmSizeHa,
                    user.FarmerProfile.VerificationStatus,
                    user.FarmerProfile.RejectionReason,
                    user.FarmerProfile.RejectionCount,
                    MaxRejections = AccountRules.MaxVerificationRejections,
                    user.FarmerProfile.PreferredLanguage
                },
                BuyerBusiness = user.BuyerBusiness is null ? null : new
                {
                    user.BuyerBusiness.Id,
                    user.BuyerBusiness.Name,
                    user.BuyerBusiness.BusinessType,
                    user.BuyerBusiness.RdbCompanyCode,
                    user.BuyerBusiness.City,
                    user.BuyerBusiness.Address,
                    user.BuyerBusiness.VerificationStatus,
                    user.BuyerBusiness.RejectionReason,
                    user.BuyerBusiness.RejectionCount,
                    MaxRejections = AccountRules.MaxVerificationRejections
                }
            };
        }

        internal static string ResolveVerificationStatus(AppUser user) => user.Role switch
        {
            "Farmer" => user.FarmerProfile?.VerificationStatus ?? "Unverified",
            "Buyer" => user.BuyerBusiness?.VerificationStatus ?? "Pending",
            _ => "Verified"
        };

        private static bool IsUniqueConstraintViolation(DbUpdateException ex) =>
            ex.InnerException is SqlException { Number: 2601 or 2627 };
    }
}