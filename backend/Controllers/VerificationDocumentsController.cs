using backend.Models.Auth;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    // Verification documents: land title / ID photo (farmers), RDB certificate (buyers)
    [ApiController]
    [Route("api/verification/documents")]
    [Authorize]
    public class VerificationDocumentsController(IVerificationDocumentService documents) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private string GetCurrentRole() =>
            User.FindFirstValue(ClaimTypes.Role) ?? "";

        private IActionResult Error<T>(DocumentResult<T> result) => result.Outcome switch
        {
            DocumentOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            DocumentOutcome.NotFound => NotFound(new { message = result.Message }),
            DocumentOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/verification/documents  – the signed-in farmer's or buyer's documents
        [HttpGet]
        [Authorize(Roles = "Farmer,Buyer")]
        public async Task<IActionResult> GetMine(CancellationToken ct)
        {
            var result = await documents.GetMineAsync(GetCurrentUserId(), GetCurrentRole(), ct);
            return result.Outcome == DocumentOutcome.Success ? Ok(result.Data) : Error(result);
        }

        // POST /api/verification/documents  – multipart form: type, file (PDF/JPG/PNG, max 5 MB). Replaces the same type.
        [HttpPost]
        [Authorize(Roles = "Farmer,Buyer")]
        [RequestSizeLimit(VerificationDocumentService.MaxSizeBytes + 64 * 1024)]
        [RequestFormLimits(MultipartBodyLengthLimit = VerificationDocumentService.MaxSizeBytes + 64 * 1024)]
        public async Task<IActionResult> Upload([FromForm] string? type, IFormFile? file, CancellationToken ct)
        {
            var result = await documents.UploadAsync(GetCurrentUserId(), GetCurrentRole(), type, file, ct);
            return result.Outcome == DocumentOutcome.Success ? Ok(result.Data) : Error(result);
        }

        // DELETE /api/verification/documents/{id}  – before verification only
        [HttpDelete("{id:int}")]
        [Authorize(Roles = "Farmer,Buyer")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var result = await documents.DeleteAsync(GetCurrentUserId(), GetCurrentRole(), id, ct);
            return result.Outcome == DocumentOutcome.Success ? NoContent() : Error(result);
        }

        // GET /api/verification/documents/{id}/file  – the owner or an admin
        [HttpGet("{id:int}/file")]
        public async Task<IActionResult> Download(int id, CancellationToken ct)
        {
            var result = await documents.OpenAsync(GetCurrentUserId(), GetCurrentRole(), id, ct);
            if (result.Outcome != DocumentOutcome.Success) return Error(result);

            var file = result.Data!;
            // ID documents must never be cached by shared caches or sniffed into another type
            Response.Headers.CacheControl = "private, no-store";
            Response.Headers.XContentTypeOptions = "nosniff";
            return File(file.Content, file.ContentType, file.FileName);
        }
    }
}
