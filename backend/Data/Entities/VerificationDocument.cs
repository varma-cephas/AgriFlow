using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    [Table("verification_document")]
    public class VerificationDocument
    {
        [Key]
        public int Id { get; set; }

        // Exactly one of these is set
        public int? FarmerUserId { get; set; }
        public int? BuyerBusinessId { get; set; }

        [Required, MaxLength(20)]
        public string Type { get; set; } = string.Empty;       // LandTitle, NationalId, RdbCertificate

        [Required, MaxLength(200)]
        public string StorageKey { get; set; } = string.Empty;

        [Required, MaxLength(150)]
        public string FileName { get; set; } = string.Empty;

        [Required, MaxLength(50)]
        public string ContentType { get; set; } = string.Empty;

        public int SizeBytes { get; set; }

        public int UploadedByUserId { get; set; }
        public DateTime UploadedAt { get; set; }
    }
}
