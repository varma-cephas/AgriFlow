using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminUsersService
    {
        Task<AdminUsersResult<AdminUserListResponse>> GetUsersAsync(
            string? role, string? search, string? district, int page, int pageSize, CancellationToken ct = default);

        Task<AdminUsersResult<CreatedAdminUserResponse>> CreateUserAsync(
            int adminUserId, CreateAdminUserRequest req, CancellationToken ct = default);

        Task<AdminUsersResult<ChangeUserRoleResponse>> ChangeRoleAsync(
            int adminUserId, int userId, ChangeUserRoleRequest req, CancellationToken ct = default);
    }
}
