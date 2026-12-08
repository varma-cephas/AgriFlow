using backend.Models.Auth;

namespace backend.Services.Interfaces
{
    // The signed-in user's own account: profile, password, sessions, closing
    public interface IAccountService
    {
        Task<AccountResult<AccountDto>> GetAsync(int userId, CancellationToken ct = default);

        Task<AccountResult<AccountDto>> UpdateProfileAsync(int userId, UpdateMyProfileRequest req, CancellationToken ct = default);

        Task<AccountResult<AccountDto>> SetLanguageAsync(int userId, SetLanguageRequest req, CancellationToken ct = default);

        Task<AccountResult<SessionRenewedResponse>> ChangePasswordAsync(int userId, ChangePasswordRequest req, CancellationToken ct = default);

        Task<AccountResult<SessionRenewedResponse>> SignOutOtherDevicesAsync(int userId, CancellationToken ct = default);

        Task<AccountResult<bool>> CloseAsync(int userId, CloseAccountRequest req, CancellationToken ct = default);
    }
}
