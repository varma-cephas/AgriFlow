using backend.Models.Auth;

namespace backend.Services.Interfaces
{
    public interface IVerificationDocumentService
    {
        Task<DocumentResult<MyVerificationDocumentsResponse>> GetMineAsync(int userId, string role, CancellationToken ct = default);

        Task<DocumentResult<VerificationDocumentDto>> UploadAsync(
            int userId, string role, string? type, IFormFile? file, CancellationToken ct = default);

        Task<DocumentResult<bool>> DeleteAsync(int userId, string role, int documentId, CancellationToken ct = default);

        // The owner (farmer, or a buyer of the business) or an admin
        Task<DocumentResult<DocumentFile>> OpenAsync(int userId, string role, int documentId, CancellationToken ct = default);
    }
}
