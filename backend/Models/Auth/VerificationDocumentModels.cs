namespace backend.Models.Auth
{
    public record VerificationDocumentDto(
        int Id,
        string Type,             // LandTitle | NationalId | RdbCertificate
        string FileName,
        string ContentType,      // application/pdf | image/jpeg | image/png
        int SizeBytes,
        DateTime UploadedAt);

    public record MyVerificationDocumentsResponse(
        List<string> AllowedTypes,     // the types this account can upload
        bool CanUpload,                // false once verified
        int MaxSizeBytes,
        List<VerificationDocumentDto> Documents);

    public enum DocumentOutcome { Success, BadRequest, Forbidden, NotFound, Conflict }

    public record DocumentResult<T>(DocumentOutcome Outcome, string Message, T? Data = default);

    public record DocumentFile(Stream Content, string ContentType, string FileName);
}
