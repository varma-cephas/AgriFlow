using backend.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Data
{
    public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
    {
        public DbSet<AppUser> Users => Set<AppUser>();
        public DbSet<BuyerBusiness> BuyerBusinesses => Set<BuyerBusiness>();
        public DbSet<FarmerProfile> FarmerProfiles => Set<FarmerProfile>();
        public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
        public DbSet<LoginAttempt> LoginAttempts => Set<LoginAttempt>();
        public DbSet<AgentFarmerAssignment> AgentFarmerAssignments => Set<AgentFarmerAssignment>();
        public DbSet<FarmVisitRequest> FarmVisitRequests => Set<FarmVisitRequest>();
        public DbSet<Crop> Crops => Set<Crop>();
        public DbSet<SeedStock> SeedStocks => Set<SeedStock>();
        public DbSet<PlantingBatch> PlantingBatches => Set<PlantingBatch>();
        public DbSet<Listing> Listings => Set<Listing>();
        public DbSet<Order> Orders => Set<Order>();
        public DbSet<OrderItem> OrderItems => Set<OrderItem>();
        public DbSet<ListingReport> ListingReports => Set<ListingReport>();
        public DbSet<Invoice> Invoices => Set<Invoice>();
        public DbSet<Dispute> Disputes => Set<Dispute>();
        public DbSet<Notification> Notifications => Set<Notification>();
        public DbSet<Payment> Payments => Set<Payment>();
        public DbSet<VerificationDocument> VerificationDocuments => Set<VerificationDocument>();
        public DbSet<PrivacyRequest> PrivacyRequests => Set<PrivacyRequest>();
        public DbSet<FarmRating> FarmRatings => Set<FarmRating>();






        

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<FarmRating>(entity =>
            {
                entity.HasIndex(r => new { r.OrderId, r.FarmerId }).IsUnique();
                entity.HasIndex(r => r.FarmerId);
                entity.HasOne(r => r.Order).WithMany().HasForeignKey(r => r.OrderId).OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(r => r.Farmer).WithMany().HasForeignKey(r => r.FarmerId).OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(r => r.BuyerBusiness).WithMany().HasForeignKey(r => r.BuyerBusinessId).OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<PrivacyRequest>(entity =>
            {
                // One open request per user at a time
                entity.HasIndex(r => r.UserId).IsUnique().HasFilter("[Status] = 'Pending'");
                entity.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<AppUser>(entity =>
            {
                entity.HasIndex(u => u.Email)
                      .IsUnique()
                      .HasFilter("[Email] IS NOT NULL");

                entity.HasOne(u => u.BuyerBusiness)
                      .WithMany(b => b.Users)
                      .HasForeignKey(u => u.BuyerBusinessId)
                      .OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<BuyerBusiness>(entity =>
            {
                entity.HasIndex(b => b.RdbCompanyCode).IsUnique();
            });

            modelBuilder.Entity<FarmerProfile>(entity =>
            {
                entity.HasIndex(f => f.NationalIdHash).IsUnique();
                entity.HasIndex(f => f.LandUpi).IsUnique();

                entity.HasOne(f => f.User)
                      .WithOne(u => u.FarmerProfile)
                      .HasForeignKey<FarmerProfile>(f => f.UserId)
                      .OnDelete(DeleteBehavior.Cascade);
            });


            modelBuilder.Entity<Listing>(entity =>
            {
                entity.HasOne(l => l.Farmer).WithMany().HasForeignKey(l => l.FarmerId).OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(l => l.Crop).WithMany().HasForeignKey(l => l.CropId).OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(l => l.Batch).WithMany().HasForeignKey(l => l.BatchId).OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<OrderItem>(entity =>
            {
                entity.HasOne(i => i.Listing).WithMany().HasForeignKey(i => i.ListingId).OnDelete(DeleteBehavior.Restrict);
            });



            modelBuilder.Entity<AgentFarmerAssignment>()
    .HasIndex(a => a.FarmerId)
    .IsUnique();

            modelBuilder.Entity<SeedStock>()
                .HasIndex(s => new { s.FarmerId, s.CropId, s.Variety })
                .IsUnique();

            modelBuilder.Entity<PlantingBatch>(entity =>
            {
                entity.HasIndex(b => b.BatchCode).IsUnique();
                entity.HasOne(b => b.SeedStock)
                      .WithMany()
                      .HasForeignKey(b => b.SeedStockId)
                      .OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<Listing>()
                .HasIndex(l => l.ListingCode)
                .IsUnique();

            modelBuilder.Entity<Order>()
                .HasIndex(o => o.OrderNumber)
                .IsUnique();

        }
    }
}
