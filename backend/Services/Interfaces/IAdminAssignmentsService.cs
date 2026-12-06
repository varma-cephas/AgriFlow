using backend.Models.Admin;

namespace backend.Services.Interfaces
{
    public interface IAdminAssignmentsService
    {
        Task<AssignmentsResult<AssignmentsOverviewResponse>> GetOverviewAsync(CancellationToken ct = default);

        Task<AssignmentsResult<AssignFarmersResponse>> AssignFarmersAsync(
            int adminUserId, AssignFarmersRequest req, CancellationToken ct = default);

        Task<AssignmentsResult<RemoveAssignmentResponse>> RemoveAssignmentAsync(
            int adminUserId, int farmerId, CancellationToken ct = default);
    }
}
