using backend.Data;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

// 1. Database (EF Core -> AgriFlowDB)
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

// 2. Data Protection (for NationalIdEncrypted) & Core Security Services
var keysDirectory = new DirectoryInfo(Path.Combine(builder.Environment.ContentRootPath, "App_Data", "keys"));
builder.Services.AddDataProtection()
    .SetApplicationName("AgriFlow")
    .PersistKeysToFileSystem(keysDirectory);
builder.Services.AddScoped<INationalIdProtector, NationalIdProtector>();
builder.Services.AddScoped<ITokenService, JwtTokenService>();
builder.Services.AddScoped<IEmailService, ResendEmailService>();
builder.Services.AddScoped<IOtpService, OtpService>();
builder.Services.AddScoped<IAuthService, AuthService>();

builder.Services.AddScoped<IMarketplaceService, MarketplaceService>();

builder.Services.AddScoped<IListingDetailService, ListingDetailService>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddScoped<IReservationService, ReservationService>();

builder.Services.AddScoped<ISeedStockService, SeedStockService>();
builder.Services.AddScoped<IPlantingBatchService, PlantingBatchService>();
builder.Services.AddScoped<IHarvestService, HarvestService>();

builder.Services.AddScoped<IAgentService, AgentService>();
builder.Services.AddScoped<ISeedStockService, SeedStockService>();
builder.Services.AddScoped<IListingReportService, ListingReportService>();
builder.Services.AddScoped<IBuyerDashboardService, BuyerDashboardService>();

builder.Services.AddScoped<IAdminVerificationService, AdminVerificationService>();
builder.Services.AddScoped<IAdminUsersService, AdminUsersService>();
builder.Services.AddScoped<IAdminAssignmentsService, AdminAssignmentsService>();
builder.Services.AddScoped<IBuyerOrdersService, BuyerOrdersService>();
builder.Services.AddScoped<IInvoicesService, InvoicesService>();
builder.Services.AddScoped<IDisputesService, DisputesService>();
builder.Services.AddScoped<IAdminOrdersService, AdminOrdersService>();
builder.Services.AddScoped<IAdminModerationService, AdminModerationService>();
builder.Services.AddScoped<IAdminDashboardService, AdminDashboardService>();




// 3. Controllers & OpenAPI/Swagger
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    // "Authorize" button: paste the JWT from POST /api/auth/verify-otp (without the "Bearer " prefix)
    options.AddSecurityDefinition("Bearer", new Microsoft.OpenApi.OpenApiSecurityScheme
    {
        Type = Microsoft.OpenApi.SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = Microsoft.OpenApi.ParameterLocation.Header,
        Description = "Paste the JWT returned from POST /api/auth/verify-otp (without the 'Bearer ' prefix)."
    });
    options.AddSecurityRequirement(document => new Microsoft.OpenApi.OpenApiSecurityRequirement
    {
        [new Microsoft.OpenApi.OpenApiSecuritySchemeReference("Bearer", document)] = []
    });
});

// 4. CORS (React Vite dev server + production domain)
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactClient", policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod());
});

// 5. Pure JWT Bearer Authentication
var jwtKey = builder.Configuration["Jwt:Key"]
    ?? throw new InvalidOperationException("Jwt:Key is not configured in User Secrets or Environment Variables.");

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };
    });

builder.Services.AddAuthorization();

// 6. Resend Client (ready for Stage 3)
builder.Services.AddHttpClient<Resend.ResendClient>();
builder.Services.Configure<Resend.ResendClientOptions>(o =>
{
    o.ApiToken = builder.Configuration["Resend:ApiKey"] ?? string.Empty;
});
builder.Services.AddTransient<Resend.IResend, Resend.ResendClient>();

var app = builder.Build();

if (app.Environment.IsDevelopment() || app.Environment.IsStaging())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        // Keep the JWT saved in localStorage across browser reloads
        options.EnablePersistAuthorization();
        options.DisplayRequestDuration();

        // Automatically capture and save the JWT when POST /api/auth/verify-otp succeeds
        options.UseResponseInterceptor("""
            (res) => {
                try {
                    if (res && res.status === 200 && res.url && res.url.toLowerCase().includes('/api/auth/verify-otp') && res.text) {
                        const body = JSON.parse(res.text);
                        const token = body.token || (body.data && body.data.token);
                        if (token && window.ui && typeof window.ui.preauthorizeApiKey === 'function') {
                            window.ui.preauthorizeApiKey('Bearer', token);
                        }
                    }
                } catch (e) {}
                return res;
            }
            """);
    });
}

app.UseHttpsRedirection();
app.UseCors("ReactClient");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.Run();