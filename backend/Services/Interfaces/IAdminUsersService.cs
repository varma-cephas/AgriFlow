using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminUsersService
    {
        Task<AdminUsersResult<AdminUserListResponse>> GetUsersAsync(
            string? role, string? search, string? district, string? status, int page, int pageSize,
            CancellationToken ct = default);

        Task<AdminUsersResult<string>> ExportUsersCsvAsync(
            int adminUserId, string? role, string? search, string? district, string? status, CancellationToken ct = default);

        Task<AdminUsersResult<CreatedAdminUserResponse>> CreateUserAsync(
            int adminUserId, CreateAdminUserRequest req, CancellationToken ct = default);

        Task<AdminUsersResult<ChangeUserRoleResponse>> ChangeRoleAsync(
            int adminUserId, int userId, ChangeUserRoleRequest req, CancellationToken ct = default);

        Task<AdminUsersResult<AdminUserDetailDto>> GetUserAsync(int userId, CancellationToken ct = default);

        Task<AdminUsersResult<UserAccountActionResponse>> UpdateUserAsync(
            int adminUserId, int userId, UpdateAdminUserRequest req, CancellationToken ct = default);

        Task<AdminUsersResult<UserAccountActionResponse>> DeactivateUserAsync(
            int adminUserId, int userId, DeactivateUserRequest req, CancellationToken ct = default);

        Task<AdminUsersResult<UserAccountActionResponse>> ReactivateUserAsync(
            int adminUserId, int userId, CancellationToken ct = default);

        Task<AdminUsersResult<AdminPasswordResetResponse>> ResetPasswordAsync(
            int adminUserId, int userId, CancellationToken ct = default);

        Task<AdminUsersResult<UserAccountActionResponse>> ResetAuthenticatorAsync(
            int adminUserId, int userId, CancellationToken ct = default);

        Task<AdminUsersResult<UserAccountActionResponse>> UnlockAsync(
            int adminUserId, int userId, CancellationToken ct = default);

        Task<AdminUsersResult<AdminUserSecurityDto>> GetSecurityAsync(int userId, CancellationToken ct = default);
    }
}
