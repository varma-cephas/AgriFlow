using System.Text;
using System.Threading.RateLimiting;
using System.Security.Claims;
using backend.Controllers;
using backend.Data;
using backend.Services;
using backend.Services.Interfaces;
using backend.Services.Storage;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// 1. Database
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

// 2. Data Protection (National IDs + TOTP Secrets) & Core Services
// Keys folder is configurable (DataProtection:KeysPath); relative paths are resolved from the content root.
var keysPath = builder.Configuration["DataProtection:KeysPath"];
if (string.IsNullOrWhiteSpace(keysPath))
    keysPath = Path.Combine("App_Data", "keys");
var keysDirectory = new DirectoryInfo(Path.IsPathRooted(keysPath)
    ? keysPath
    : Path.Combine(builder.Environment.ContentRootPath, keysPath));

// National IDs are hashed with their own key, never with the JWT signing key.
if (string.IsNullOrWhiteSpace(builder.Configuration["NationalId:HmacKey"]))
    throw new InvalidOperationException(
        "NationalId:HmacKey is not configured. Set it with: dotnet user-secrets set \"NationalId:HmacKey\" \"<random 64-character key>\" --project backend");

builder.Services.AddDataProtection()
    .SetApplicationName("AgriFlow")
    .PersistKeysToFileSystem(keysDirectory);

builder.Services.AddScoped<INationalIdProtector, NationalIdProtector>();
builder.Services.AddScoped<ITotpMfaService, TotpMfaService>();
builder.Services.AddScoped<ITokenService, JwtTokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IVerificationResubmitService, VerificationResubmitService>();

builder.Services.AddScoped<IMarketplaceService, MarketplaceService>();
builder.Services.AddScoped<IListingDetailService, ListingDetailService>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<IReservationService, ReservationService>();

builder.Services.AddScoped<IAuditLogService, AuditLogService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<IAdminPaymentsService, AdminPaymentsService>();
builder.Services.AddScoped<IVerificationDocumentService, VerificationDocumentService>();
builder.Services.AddScoped<IAccountService, AccountService>();
builder.Services.AddScoped<IPrivacyService, PrivacyService>();
builder.Services.AddScoped<IRatingService, RatingService>();

// Uploaded files: local folder in development, private S3 bucket in production
var fileStorage = builder.Configuration.GetSection(FileStorageOptions.Section).Get<FileStorageOptions>() ?? new FileStorageOptions();
if (fileStorage.Provider.Equals("S3", StringComparison.OrdinalIgnoreCase))
{
    if (string.IsNullOrWhiteSpace(fileStorage.S3Bucket))
        throw new InvalidOperationException("FileStorage:S3Bucket is required when FileStorage:Provider is S3.");
    builder.Services.AddSingleton<Amazon.S3.IAmazonS3>(_ => string.IsNullOrWhiteSpace(fileStorage.S3Region)
        ? new Amazon.S3.AmazonS3Client()
        : new Amazon.S3.AmazonS3Client(Amazon.RegionEndpoint.GetBySystemName(fileStorage.S3Region)));
    builder.Services.AddSingleton<IFileStorage>(sp =>
        new S3FileStorage(sp.GetRequiredService<Amazon.S3.IAmazonS3>(), fileStorage.S3Bucket));
}
else
{
    builder.Services.AddSingleton<IFileStorage>(sp =>
        new LocalFileStorage(fileStorage.LocalPath, sp.GetRequiredService<IWebHostEnvironment>()));
}
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ILoginGuard, LoginGuard>();
builder.Services.AddScoped<IAdminSecurityService, AdminSecurityService>();
builder.Services.AddScoped<IFarmerAccessService, FarmerAccessService>();
builder.Services.AddScoped<IAgentService, AgentService>();
builder.Services.AddScoped<IListingReportService, ListingReportService>();
builder.Services.AddScoped<IBuyerDashboardService, BuyerDashboardService>();

builder.Services.AddScoped<IAdminVerificationService, AdminVerificationService>();
builder.Services.AddScoped<IAdminUsersService, AdminUsersService>();
builder.Services.AddScoped<IAdminAssignmentsService, AdminAssignmentsService>();
builder.Services.AddScoped<IBuyerOrdersService, BuyerOrdersService>();
builder.Services.AddScoped<ISeedStockService, SeedStockService>();
builder.Services.AddScoped<IPlantingBatchService, PlantingBatchService>();
builder.Services.AddScoped<IHarvestService, HarvestService>();
builder.Services.AddScoped<IInvoicesService, InvoicesService>();
builder.Services.AddScoped<IDisputesService, DisputesService>();
builder.Services.AddScoped<IAdminOrdersService, AdminOrdersService>();
builder.Services.AddScoped<IAdminModerationService, AdminModerationService>();
builder.Services.AddScoped<IAdminDashboardService, AdminDashboardService>();
builder.Services.AddScoped<IAdminAuditLogService, AdminAuditLogService>();


// 3. Rate Limiting (Brute-force protection on Login & TOTP MFA)
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // Per client address, so one guesser can't use up everyone's sign-ins (accounts also lock: SecurityRules)
    options.AddPolicy("auth", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            SecurityRules.ClientIp(httpContext) ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0
            }));

    // Account actions that check the current password (change password, close account): per signed-in user,
    // so someone with a stolen session can't guess the password, and one user can't use up another's limit
    options.AddPolicy(AccountController.PasswordCheckLimit, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(15),
                QueueLimit = 0
            }));
});


// 4. Health checks (GET /health, anonymous)
builder.Services.AddHealthChecks();

// 5. Controllers & Swagger
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new Microsoft.OpenApi.OpenApiSecurityScheme
    {
        Type = Microsoft.OpenApi.SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = Microsoft.OpenApi.ParameterLocation.Header,
        Description = "Paste the JWT returned from /api/auth/mfa/verify or /api/auth/mfa/confirm."
    });
    options.AddSecurityRequirement(document => new Microsoft.OpenApi.OpenApiSecurityRequirement
    {
        [new Microsoft.OpenApi.OpenApiSecuritySchemeReference("Bearer", document)] = []
    });
});

// 6. CORS
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactClient", policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod());
});

// 7. JWT Bearer Authentication & Mandatory MFA Policies
var jwtKey = builder.Configuration["Jwt:Key"]
    ?? throw new InvalidOperationException("Jwt:Key is not configured in User Secrets or Environment Variables.");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ClockSkew = TimeSpan.FromSeconds(15)
        };

        // Deactivated accounts are signed out on their next request
        // Signed-in requests refused for missing rights are logged as AccessDenied (security alerts)
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = ActiveAccountCheck.OnTokenValidated,
            OnForbidden = AccessDeniedLog.OnForbidden
        };
    });

builder.Services.AddAuthorization(options =>
{
    // All domain endpoints reject pre-auth MFA tokens and require completed MFA
    options.DefaultPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .RequireClaim("amr", "mfa")
        .RequireAssertion(ctx => !ctx.User.HasClaim("token_use", "mfa_preauth"))
        .Build();

    // Only valid during mandatory initial QR setup
    options.AddPolicy("MfaPreAuthSetup", policy =>
        policy.RequireAuthenticatedUser()
              .RequireClaim("token_use", "mfa_preauth")
              .RequireClaim("mfa_purpose", "mfa_setup"));

    // Any sign-in step after the password (setup or code entry): replacing a temporary password
    options.AddPolicy("MfaPreAuth", policy =>
        policy.RequireAuthenticatedUser()
              .RequireClaim("token_use", "mfa_preauth"));
});

var app = builder.Build();

// Global error handler: log the exception, never send its details to the client (all environments)
app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    if (error is not null)
    {
        context.RequestServices.GetRequiredService<ILoggerFactory>()
            .CreateLogger("GlobalExceptionHandler")
            .LogError(error, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
    }

    context.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await context.Response.WriteAsJsonAsync(new { message = "Something went wrong. Please try again." });
}));

if (!app.Environment.IsDevelopment())
    app.UseHsts();

if (app.Environment.IsDevelopment() || app.Environment.IsStaging())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.EnablePersistAuthorization();
        options.DisplayRequestDuration();
        options.UseResponseInterceptor(
            "(res) => { try { const url = (res && res.url) ? res.url.toLowerCase() : ''; if (res && res.status === 200 && (url.includes('/api/auth/mfa/verify') || url.includes('/api/auth/mfa/confirm')) && res.text) { const body = JSON.parse(res.text); const token = body.token || (body.auth && body.auth.token); if (token && window.ui && typeof window.ui.preauthorizeApiKey === 'function') { window.ui.preauthorizeApiKey('Bearer', token); } } } catch (e) {} return res; }"
        );
    });
}

app.UseHttpsRedirection();
app.UseCors("ReactClient");

app.UseAuthentication();
// After authentication, so per-user limits can see who is signed in
app.UseRateLimiter();
app.UseAuthorization();

app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();
app.Run();

public partial class Program { }