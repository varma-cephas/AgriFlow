using backend.Data;
using backend.Data.Entities;
using backend.Models.Auth;
using backend.Services.Interfaces;
using backend.Services.Storage;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    // Land title / ID photo for farms, RDB certificate for businesses.
    // Uploaded while waiting for verification or after a rejection; read by the owner and admins.
    public class VerificationDocumentService(
        AppDbContext db,
        IFileStorage storage,
        IAuditLogService audit,
        ILogger<VerificationDocumentService> logger) : IVerificationDocumentService
    {
        public const int MaxSizeBytes = 5 * 1024 * 1024;
        private const int FileNameMaxLength = 150;

        private static readonly string[] FarmTypes = ["LandTitle", "NationalId"];
        private static readonly string[] BusinessTypes = ["RdbCertificate"];

        public static string TypeLabel(string type) => type switch
        {
            "LandTitle" => "Land title",
            "NationalId" => "National ID photo",
            "RdbCertificate" => "RDB certificate",
            _ => type
        };

        // ---------- the signed-in user's own documents ----------

        public async Task<DocumentResult<MyVerificationDocumentsResponse>> GetMineAsync(
            int userId, string role, CancellationToken ct = default)
        {
            var owner = await ResolveOwnerAsync(userId, role, ct);
            if (owner is null)
                return new(DocumentOutcome.Forbidden, "Only farmers and buyers upload verification documents.");

            var docs = await OwnedBy(owner)
                .OrderBy(d => d.Type)
                .Select(d => new VerificationDocumentDto(d.Id, d.Type, d.FileName, d.ContentType, d.SizeBytes, d.UploadedAt))
                .ToListAsync(ct);

            return new(DocumentOutcome.Success, "OK", new MyVerificationDocumentsResponse(
                owner.AllowedTypes.ToList(), owner.CanUpload, MaxSizeBytes, docs));
        }

        public async Task<DocumentResult<VerificationDocumentDto>> UploadAsync(
            int userId, string role, string? type, IFormFile? file, CancellationToken ct = default)
        {
            var owner = await ResolveOwnerAsync(userId, role, ct);
            if (owner is null)
                return new(DocumentOutcome.Forbidden, "Only farmers and buyers upload verification documents.");
            if (!owner.CanUpload)
                return new(DocumentOutcome.Forbidden, "Your details are already verified, so documents can no longer be changed.");

            var docType = owner.AllowedTypes.FirstOrDefault(t => t.Equals(type?.Trim(), StringComparison.OrdinalIgnoreCase));
            if (docType is null)
                return new(DocumentOutcome.BadRequest, $"Document type must be {string.Join(" or ", owner.AllowedTypes)}.");

            if (file is null || file.Length == 0)
                return new(DocumentOutcome.BadRequest, "Choose a file to upload.");
            if (file.Length > MaxSizeBytes)
                return new(DocumentOutcome.BadRequest, "The file must be 5 MB or smaller.");

            // Read it once into memory (max 5 MB) so the type is checked on the real bytes
            using var buffer = new MemoryStream((int)file.Length);
            await file.CopyToAsync(buffer, ct);
            var detected = DetectType(buffer.GetBuffer().AsSpan(0, (int)buffer.Length));
            if (detected is null)
                return new(DocumentOutcome.BadRequest, "Upload a PDF, JPG or PNG file.");

            var key = $"verification/{Guid.NewGuid():N}{detected.Value.Extension}";
            buffer.Position = 0;
            await storage.SaveAsync(key, buffer, detected.Value.ContentType, ct);

            var existing = await OwnedBy(owner).FirstOrDefaultAsync(d => d.Type == docType, ct);
            var oldKey = existing?.StorageKey;
            var doc = existing ?? new VerificationDocument
            {
                FarmerUserId = owner.FarmerUserId,
                BuyerBusinessId = owner.BuyerBusinessId,
                Type = docType
            };
            doc.StorageKey = key;
            doc.FileName = SafeFileName(file.FileName, detected.Value.Extension);
            doc.ContentType = detected.Value.ContentType;
            doc.SizeBytes = (int)buffer.Length;
            doc.UploadedByUserId = userId;
            doc.UploadedAt = DateTime.UtcNow;
            if (existing is null) db.VerificationDocuments.Add(doc);

            audit.Add(userId, owner.AuditEntity, owner.AuditEntityId, existing is null ? "UploadedDocument" : "ReplacedDocument",
                $"{(existing is null ? "Uploaded" : "Replaced")} {TypeLabel(docType)} ({doc.FileName}, {doc.SizeBytes / 1024} KB)");

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                // Two uploads of the same type at once: keep the one that won
                await TryDeleteAsync(key);
                return new(DocumentOutcome.Conflict, "This document was just uploaded from another window. Please refresh.");
            }
            catch
            {
                await TryDeleteAsync(key);
                throw;
            }

            if (oldKey is not null) await TryDeleteAsync(oldKey);

            return new(DocumentOutcome.Success, $"{TypeLabel(docType)} uploaded.",
                new VerificationDocumentDto(doc.Id, doc.Type, doc.FileName, doc.ContentType, doc.SizeBytes, doc.UploadedAt));
        }

        public async Task<DocumentResult<bool>> DeleteAsync(int userId, string role, int documentId, CancellationToken ct = default)
        {
            var owner = await ResolveOwnerAsync(userId, role, ct);
            if (owner is null)
                return new(DocumentOutcome.Forbidden, "Only farmers and buyers upload verification documents.");

            var doc = await OwnedBy(owner).FirstOrDefaultAsync(d => d.Id == documentId, ct);
            if (doc is null)
                return new(DocumentOutcome.NotFound, "Document not found.");
            if (!owner.CanUpload)
                return new(DocumentOutcome.Forbidden, "Your details are already verified, so documents can no longer be changed.");

            db.VerificationDocuments.Remove(doc);
            audit.Add(userId, owner.AuditEntity, owner.AuditEntityId, "RemovedDocument", $"Removed {TypeLabel(doc.Type)} ({doc.FileName})");
            await db.SaveChangesAsync(ct);
            await TryDeleteAsync(doc.StorageKey);

            return new(DocumentOutcome.Success, "Document removed.", true);
        }

        public async Task<DocumentResult<DocumentFile>> OpenAsync(int userId, string role, int documentId, CancellationToken ct = default)
        {
            var doc = await db.VerificationDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == documentId, ct);
            if (doc is null)
                return new(DocumentOutcome.NotFound, "Document not found.");

            var allowed = role switch
            {
                "Admin" => true,
                "Farmer" => doc.FarmerUserId == userId,
                "Buyer" => doc.BuyerBusinessId is not null &&
                           await db.Users.AnyAsync(u => u.Id == userId && u.BuyerBusinessId == doc.BuyerBusinessId, ct),
                _ => false
            };
            // Same answer as "not found" so ids can't be probed
            if (!allowed)
                return new(DocumentOutcome.NotFound, "Document not found.");

            var stream = await storage.OpenReadAsync(doc.StorageKey, ct);
            if (stream is null)
            {
                logger.LogWarning("Verification document {DocumentId} is missing from file storage", doc.Id);
                return new(DocumentOutcome.NotFound, "The file could not be found. Please upload it again.");
            }

            return new(DocumentOutcome.Success, "OK", new DocumentFile(stream, doc.ContentType, doc.FileName));
        }

        // ---------- helpers ----------

        private sealed record Owner(
            int? FarmerUserId, int? BuyerBusinessId, string[] AllowedTypes, bool CanUpload, string AuditEntity, string AuditEntityId);

        private async Task<Owner?> ResolveOwnerAsync(int userId, string role, CancellationToken ct)
        {
            if (role == "Farmer")
            {
                var status = await db.FarmerProfiles.Where(f => f.UserId == userId)
                    .Select(f => f.VerificationStatus).FirstOrDefaultAsync(ct);
                return status is null
                    ? null
                    : new Owner(userId, null, FarmTypes, status != "Verified", "FarmerProfile", userId.ToString());
            }

            if (role == "Buyer")
            {
                var business = await db.Users.Where(u => u.Id == userId && u.BuyerBusinessId != null)
                    .Select(u => new { Id = u.BuyerBusinessId!.Value, u.BuyerBusiness!.VerificationStatus })
                    .FirstOrDefaultAsync(ct);
                return business is null
                    ? null
                    : new Owner(null, business.Id, BusinessTypes, business.VerificationStatus != "Verified",
                        "BuyerBusiness", business.Id.ToString());
            }

            return null;
        }

        private IQueryable<VerificationDocument> OwnedBy(Owner owner) =>
            owner.FarmerUserId is int farmerId
                ? db.VerificationDocuments.Where(d => d.FarmerUserId == farmerId)
                : db.VerificationDocuments.Where(d => d.BuyerBusinessId == owner.BuyerBusinessId);

        // The file's first bytes decide its type; the browser's Content-Type and the file name are not trusted
        private static (string ContentType, string Extension)? DetectType(ReadOnlySpan<byte> bytes)
        {
            if (bytes.StartsWith("%PDF-"u8)) return ("application/pdf", ".pdf");
            if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) return ("image/jpeg", ".jpg");
            if (bytes.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ("image/png", ".png");
            return null;
        }

        // Display name only: no folders, no odd characters, the extension matching the real type
        private static string SafeFileName(string? original, string extension)
        {
            var name = Path.GetFileNameWithoutExtension(Path.GetFileName(original ?? "")) ?? "";
            var cleaned = new string(name.Where(c => char.IsLetterOrDigit(c) || c is ' ' or '-' or '_' or '.').ToArray()).Trim();
            if (cleaned.Length == 0) cleaned = "document";
            var max = FileNameMaxLength - extension.Length;
            return (cleaned.Length > max ? cleaned[..max] : cleaned) + extension;
        }

        private async Task TryDeleteAsync(string key)
        {
            try
            {
                await storage.DeleteAsync(key);
            }
            catch (Exception ex)
            {
                // A leftover file is harmless; log it so it can be cleaned up
                logger.LogWarning(ex, "Could not delete stored file {StorageKey}", key);
            }
        }
    }
}
