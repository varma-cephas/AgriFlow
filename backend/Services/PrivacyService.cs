using System.Security.Cryptography;
using backend.Data;
using backend.Data.Entities;
using backend.Models.Privacy;
using backend.Services.Interfaces;
using backend.Services.Storage;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    // Privacy notice acceptance, "download my data" and erasure requests
    public class PrivacyService(
        AppDbContext db,
        IAuditLogService audit,
        INotificationService notifications,
        IFileStorage storage,
        ILogger<PrivacyService> logger) : IPrivacyService
    {
        private const string Pending = "Pending";

        public async Task<PrivacyResult<PrivacyStatusDto>> GetStatusAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            return user is null
                ? new(PrivacyOutcome.NotFound, "Account not found.")
                : new(PrivacyOutcome.Success, "OK", await StatusAsync(user, ct));
        }

        public async Task<PrivacyResult<PrivacyStatusDto>> AcceptAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null) return new(PrivacyOutcome.NotFound, "Account not found.");

            if (user.PrivacyPolicyVersion != PrivacyRules.CurrentVersion)
            {
                user.PrivacyPolicyVersion = PrivacyRules.CurrentVersion;
                user.PrivacyAcceptedAt = DateTime.UtcNow;
                audit.Add(userId, "AppUser", userId.ToString(), "AcceptedPrivacyNotice", $"Accepted privacy notice {PrivacyRules.CurrentVersion}.");
                await db.SaveChangesAsync(ct);
            }
            return new(PrivacyOutcome.Success, "OK", await StatusAsync(user, ct));
        }

        public async Task<PrivacyResult<object>> ExportAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users.AsNoTracking()
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null) return new(PrivacyOutcome.NotFound, "Account not found.");

            var farm = user.FarmerProfile;
            var business = user.BuyerBusiness;

            object? farming = null;
            if (farm is not null)
            {
                farming = new
                {
                    SeedStock = await db.SeedStocks.AsNoTracking().Where(s => s.FarmerId == userId)
                        .Select(s => new { Crop = s.Crop.Name, s.Variety, s.Supplier, s.Quantity, s.Unit, s.CreatedAt }).ToListAsync(ct),
                    PlantingBatches = await db.PlantingBatches.AsNoTracking().Where(b => b.FarmerId == userId)
                        .Select(b => new { b.BatchCode, Crop = b.SeedStock.Crop.Name, b.SeedStock.Variety, b.QuantityPlanted, b.PlantingDate,
                            b.PredictedHarvestDate, b.FieldName, b.AreaHa, b.Status, b.ActualYield, b.YieldUnit, b.HarvestDate }).ToListAsync(ct),
                    Listings = await db.Listings.AsNoTracking().Where(l => l.FarmerId == userId)
                        .Select(l => new { l.ListingCode, Crop = l.Crop.Name, l.Grade, l.Unit, l.PricePerUnit, l.EstimatedQty,
                            l.AvailableQty, l.Status, l.Description, l.CreatedAt }).ToListAsync(ct),
                    OrdersReceived = await db.OrderItems.AsNoTracking().Where(oi => oi.Listing.FarmerId == userId)
                        .OrderBy(oi => oi.Order.CreatedAt)
                        .Select(oi => new { oi.Order.OrderNumber, Buyer = oi.Order.BuyerBusiness.Name, Crop = oi.Listing.Crop.Name,
                            oi.QtyRequested, oi.QtyConfirmed, oi.QtyDispatched, oi.QtyAccepted, oi.QtyRejected, oi.UnitPrice,
                            oi.Status, OrderedAt = oi.Order.CreatedAt, oi.DeliveredAt }).ToListAsync(ct),
                    Invoices = await db.Invoices.AsNoTracking()
                        .Where(i => db.OrderItems.Any(oi => oi.OrderId == i.OrderId && oi.Listing.FarmerId == userId))
                        .Select(i => new { i.InvoiceNumber, i.Amount, i.Status, i.IssuedAt, i.DueDate, i.PaidAt }).ToListAsync(ct),
                    RatingsReceived = await db.FarmRatings.AsNoTracking().Where(r => r.FarmerId == userId)
                        .Select(r => new { r.Order.OrderNumber, Buyer = r.BuyerBusiness.Name, r.Stars, r.Comment, r.CommentHidden, r.CreatedAt }).ToListAsync(ct),
                };
            }

            object? buying = null;
            if (business is not null)
            {
                var businessId = business.Id;
                buying = new
                {
                    OrdersPlacedByYou = await db.Orders.AsNoTracking().Where(o => o.PlacedByUserId == userId)
                        .OrderBy(o => o.CreatedAt)
                        .Select(o => new { o.OrderNumber, o.Status, o.TotalAmount, o.DeliveryAddress, o.DeliveryDate, o.CreatedAt,
                            Items = o.Items.Select(oi => new { Crop = oi.Listing.Crop.Name, Farm = oi.Listing.Farmer.FarmName,
                                oi.QtyRequested, oi.QtyAccepted, oi.QtyRejected, oi.UnitPrice, oi.Status }) }).ToListAsync(ct),
                    BusinessInvoices = await db.Invoices.AsNoTracking()
                        .Where(i => db.Orders.Any(o => o.Id == i.OrderId && o.BuyerBusinessId == businessId))
                        .Select(i => new { i.InvoiceNumber, i.Amount, i.Status, i.IssuedAt, i.DueDate, i.PaidAt }).ToListAsync(ct),
                    PaymentsYouReported = await db.Payments.AsNoTracking().Where(p => p.SubmittedByUserId == userId)
                        .Select(p => new { p.Invoice.InvoiceNumber, p.Amount, p.Method, p.Reference, p.PaidOn, p.Status, p.ReceiptNumber }).ToListAsync(ct),
                    RatingsYouGave = await db.FarmRatings.AsNoTracking().Where(r => r.RatedByUserId == userId)
                        .Select(r => new { r.Order.OrderNumber, Farm = r.Farmer.FarmName, r.Stars, r.Comment, r.CreatedAt }).ToListAsync(ct),
                };
            }

            var export = new
            {
                ExportedAt = DateTime.UtcNow,
                About = "Personal data AgriFlow holds about you. Records shared with others (orders, invoices) are included as they appear to you.",
                Account = new
                {
                    user.Id, user.FullName, user.Email, user.Phone, user.Role, user.JobTitle, user.IsActive,
                    user.IsMfaEnabled, user.CreatedAt, user.LastLoginAt,
                    PrivacyNoticeAccepted = user.PrivacyPolicyVersion, user.PrivacyAcceptedAt
                },
                Farm = farm is null ? null : new
                {
                    farm.FarmName, NationalId = farm.NationalIdMasked, farm.LandUpi, farm.Province, farm.District, farm.Sector,
                    farm.Cell, farm.Village, farm.MainCrops, farm.FarmSizeHa, farm.CooperativeName, farm.CooperativeMemberNo,
                    farm.PreferredLanguage, farm.VerificationStatus, farm.VerifiedAt, farm.RejectionReason,
                    RegisteredByAgent = farm.RegisteredByAgentId != null, farm.CreatedAt
                },
                Business = business is null ? null : new
                {
                    business.Name, business.BusinessType, business.RdbCompanyCode, business.Address, business.City, business.Phone,
                    business.VerificationStatus, business.VerifiedAt, business.CreatedAt
                },
                Farming = farming,
                Buying = buying,
                VerificationDocuments = await db.VerificationDocuments.AsNoTracking()
                    .Where(d => d.FarmerUserId == userId || d.UploadedByUserId == userId)
                    .Select(d => new { d.Type, d.FileName, d.ContentType, d.SizeBytes, d.UploadedAt }).ToListAsync(ct),
                Notifications = await db.Notifications.AsNoTracking().Where(n => n.UserId == userId)
                    .OrderByDescending(n => n.CreatedAt)
                    .Select(n => new { n.Type, n.Title, n.Body, n.IsRead, n.CreatedAt }).ToListAsync(ct),
                ActivityLog = await db.AuditLogs.AsNoTracking().Where(a => a.ActorUserId == userId || a.OnBehalfOfFarmerId == userId)
                    .OrderByDescending(a => a.At).Take(1000)
                    .Select(a => new { a.At, a.Action, a.Summary, a.Result }).ToListAsync(ct),
                SignInHistory = await db.LoginAttempts.AsNoTracking().Where(a => a.UserId == userId)
                    .OrderByDescending(a => a.At).Take(200)
                    .Select(a => new { a.At, a.IpAddress, a.Outcome }).ToListAsync(ct),
                PrivacyRequests = await db.PrivacyRequests.AsNoTracking().Where(r => r.UserId == userId)
                    .Select(r => new { r.Type, r.Status, r.Reason, r.RequestedAt, r.ReviewedAt, r.ReviewNote }).ToListAsync(ct),
            };

            audit.Add(userId, "AppUser", userId.ToString(), "ExportedOwnData", "Downloaded a copy of their personal data.");
            await db.SaveChangesAsync(ct);
            return new(PrivacyOutcome.Success, "OK", export);
        }

        public async Task<PrivacyResult<PrivacyStatusDto>> RequestErasureAsync(int userId, RequestErasureRequest req, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null) return new(PrivacyOutcome.NotFound, "Account not found.");

            if (await db.PrivacyRequests.AnyAsync(r => r.UserId == userId && r.Status == Pending, ct))
                return new(PrivacyOutcome.Conflict, "You already asked for your data to be deleted. An administrator will handle it.");

            var blocked = await AccountService.OpenObligationsAsync(db, user, ct);
            if (blocked is not null) return new(PrivacyOutcome.Conflict, blocked);

            if (!BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
                return new(PrivacyOutcome.BadRequest, "Your password is not correct.");

            var reason = string.IsNullOrWhiteSpace(req.Reason) ? null : req.Reason.Trim();
            db.PrivacyRequests.Add(new PrivacyRequest { UserId = userId, Type = "Erasure", Status = Pending, Reason = reason });
            audit.Add(userId, "AppUser", userId.ToString(), "RequestedDataErasure", reason is null ? "Asked for their personal data to be deleted." : $"Asked for their personal data to be deleted: {reason}");
            await notifications.NotifyAdminsAsync("PrivacyRequest", $"Data deletion request: {user.FullName}",
                $"{user.Role} account. Check for open orders, then complete or reject it.", "/admin/privacy", ct);
            await db.SaveChangesAsync(ct);

            return new(PrivacyOutcome.Success, "OK", await StatusAsync(user, ct));
        }

        public async Task<PrivacyResult<PrivacyStatusDto>> CancelErasureAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null) return new(PrivacyOutcome.NotFound, "Account not found.");

            var request = await db.PrivacyRequests.FirstOrDefaultAsync(r => r.UserId == userId && r.Status == Pending, ct);
            if (request is null) return new(PrivacyOutcome.NotFound, "You have no deletion request waiting.");

            db.PrivacyRequests.Remove(request);
            audit.Add(userId, "AppUser", userId.ToString(), "CancelledDataErasure", "Withdrew their data deletion request.");
            await db.SaveChangesAsync(ct);
            return new(PrivacyOutcome.Success, "OK", await StatusAsync(user, ct));
        }

        public async Task<PrivacyResult<AdminPrivacyRequestListResponse>> GetRequestsAsync(string? status, CancellationToken ct = default)
        {
            var query = db.PrivacyRequests.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
                query = query.Where(r => r.Status == status);

            var requests = await query.OrderBy(r => r.Status == Pending ? 0 : 1).ThenByDescending(r => r.RequestedAt)
                .Take(200).Select(r => r.Id).ToListAsync(ct);

            var items = new List<AdminPrivacyRequestDto>();
            foreach (var id in requests)
                items.Add((await AdminDtoAsync(id, ct))!);

            return new(PrivacyOutcome.Success, "OK", new AdminPrivacyRequestListResponse
            {
                Items = items,
                PendingCount = await db.PrivacyRequests.CountAsync(r => r.Status == Pending, ct)
            });
        }

        public async Task<PrivacyResult<AdminPrivacyRequestDto>> RejectAsync(int adminId, int requestId, string? note, CancellationToken ct = default)
        {
            var request = await db.PrivacyRequests.FirstOrDefaultAsync(r => r.Id == requestId, ct);
            if (request is null) return new(PrivacyOutcome.NotFound, "Request not found.");
            if (request.Status != Pending) return new(PrivacyOutcome.Conflict, "This request was already handled.");

            var cleanNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            if (cleanNote is null) return new(PrivacyOutcome.BadRequest, "Tell the user why the data cannot be deleted.");

            request.Status = "Rejected";
            request.ReviewedByUserId = adminId;
            request.ReviewedAt = DateTime.UtcNow;
            request.ReviewNote = cleanNote;
            audit.Add(adminId, "PrivacyRequest", request.Id.ToString(), "RejectedDataErasure", $"Rejected data deletion for user {request.UserId}: {cleanNote}");
            var role = await db.Users.Where(u => u.Id == request.UserId).Select(u => u.Role).FirstAsync(ct);
            notifications.Notify(request.UserId, "PrivacyRequestRejected", "Your data deletion request was not completed", cleanNote,
                $"/{role.ToLowerInvariant()}/account");
            await db.SaveChangesAsync(ct);

            return new(PrivacyOutcome.Success, "OK", await AdminDtoAsync(request.Id, ct));
        }

        public async Task<PrivacyResult<AdminPrivacyRequestDto>> CompleteAsync(int adminId, int requestId, string? note, CancellationToken ct = default)
        {
            var request = await db.PrivacyRequests.FirstOrDefaultAsync(r => r.Id == requestId, ct);
            if (request is null) return new(PrivacyOutcome.NotFound, "Request not found.");
            if (request.Status != Pending) return new(PrivacyOutcome.Conflict, "This request was already handled.");

            var user = await db.Users.Include(u => u.FarmerProfile).FirstAsync(u => u.Id == request.UserId, ct);
            var blocked = await AccountService.OpenObligationsAsync(db, user, ct);
            if (blocked is not null)
                return new(PrivacyOutcome.Conflict, "Not yet. The user was told: " + blocked);

            var documents = await db.VerificationDocuments
                .Where(d => d.FarmerUserId == user.Id)      // a business's RDB certificate belongs to the business, not the person
                .ToListAsync(ct);
            var storageKeys = documents.Select(d => d.StorageKey).ToList();

            var email = user.Email;

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            Erase(user);
            db.VerificationDocuments.RemoveRange(documents);
            await db.Notifications.Where(n => n.UserId == user.Id).ExecuteDeleteAsync(ct);
            // Sign-in history holds the email and IP addresses
            await db.LoginAttempts.Where(a => a.UserId == user.Id || (email != null && a.Email == email)).ExecuteDeleteAsync(ct);

            request.Status = "Completed";
            request.ReviewedByUserId = adminId;
            request.ReviewedAt = DateTime.UtcNow;
            request.ReviewNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            request.Reason = null;      // the user's own words go too

            audit.Add(adminId, "PrivacyRequest", request.Id.ToString(), "CompletedDataErasure",
                $"Erased personal data of user {user.Id} ({user.Role}). Orders, invoices and payments kept without the name.");
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            // Files go after the commit: a failed delete leaves an orphan file, never a broken record
            foreach (var key in storageKeys)
            {
                try { await storage.DeleteAsync(key, ct); }
                catch (Exception ex) { logger.LogWarning(ex, "Could not delete erased user's file {Key}", key); }
            }

            return new(PrivacyOutcome.Success, "OK", await AdminDtoAsync(request.Id, ct));
        }

        // Replaces everything that identifies the person. The row stays so orders, invoices and the audit log still add up.
        private static void Erase(AppUser user)
        {
            var label = $"Deleted user #{user.Id}";
            user.FullName = label;
            user.Email = null;
            user.Phone = null;
            user.JobTitle = null;
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
            user.TotpSecretEncrypted = null;
            user.MfaRecoveryCodesHash = null;
            user.IsMfaEnabled = false;
            user.IsActive = false;
            user.SuspendedReason = "Personal data deleted on request";
            user.SessionVersion++;
            user.MustChangePassword = false;
            user.FailedLoginCount = 0;
            user.LockedUntil = null;

            if (user.FarmerProfile is { } farm)
            {
                farm.FarmName = $"Deleted farm #{user.Id}";
                farm.NationalIdEncrypted = [];
                farm.NationalIdHash = SHA256.HashData(RandomNumberGenerator.GetBytes(32));   // unique, matches no real ID
                farm.NationalIdMasked = "Deleted";
                farm.LandUpi = $"DELETED-{user.Id}";
                farm.Sector = "—";
                farm.Cell = "—";
                farm.Village = "—";
                farm.CooperativeName = null;
                farm.CooperativeMemberNo = null;
                farm.RejectionReason = null;
            }
        }

        private async Task<PrivacyStatusDto> StatusAsync(AppUser user, CancellationToken ct)
        {
            var latest = await db.PrivacyRequests.AsNoTracking().Where(r => r.UserId == user.Id)
                .OrderByDescending(r => r.RequestedAt)
                .Select(r => new PrivacyRequestDto
                {
                    Id = r.Id, Type = r.Type, Status = r.Status, Reason = r.Reason, RequestedAt = r.RequestedAt,
                    ReviewedAt = r.ReviewedAt, ReviewNote = r.ReviewNote
                })
                .FirstOrDefaultAsync(ct);

            return new PrivacyStatusDto
            {
                CurrentVersion = PrivacyRules.CurrentVersion,
                AcceptedVersion = user.PrivacyPolicyVersion,
                AcceptedAt = user.PrivacyAcceptedAt,
                AcceptanceNeeded = user.PrivacyPolicyVersion != PrivacyRules.CurrentVersion,
                LatestRequest = latest,
                ErasureBlockedReason = latest?.Status == Pending ? null : await AccountService.OpenObligationsAsync(db, user, ct),
            };
        }

        private async Task<AdminPrivacyRequestDto?> AdminDtoAsync(int requestId, CancellationToken ct)
        {
            var dto = await db.PrivacyRequests.AsNoTracking().Where(r => r.Id == requestId)
                .Select(r => new AdminPrivacyRequestDto
                {
                    Id = r.Id, Type = r.Type, Status = r.Status, Reason = r.Reason, RequestedAt = r.RequestedAt,
                    ReviewedAt = r.ReviewedAt, ReviewNote = r.ReviewNote,
                    UserId = r.UserId, FullName = r.User.FullName, Email = r.User.Email, Role = r.User.Role,
                    FarmOrBusiness = r.User.FarmerProfile != null ? r.User.FarmerProfile.FarmName
                        : r.User.BuyerBusiness != null ? r.User.BuyerBusiness.Name : null,
                    ReviewedBy = db.Users.Where(u => u.Id == r.ReviewedByUserId).Select(u => u.FullName).FirstOrDefault(),
                })
                .FirstOrDefaultAsync(ct);

            if (dto is { Status: Pending })
            {
                var user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == dto.UserId, ct);
                dto.BlockedReason = await AccountService.OpenObligationsAsync(db, user, ct);
            }
            return dto;
        }
    }
}
