# AgriFlow
Dot Net Group Project

## Tech Stack & Installed Packages

### Backend 
- **Framework:** ASP.NET Core Web API (.NET 8 / .NET 9)
- **Database & ORM:** SQL Server + Entity Framework Core 
- **NuGet Packages:**
  - `Microsoft.EntityFrameworkCore.SqlServer` — EF Core SQL Server provider
  - `Microsoft.EntityFrameworkCore.Tools` — Package Manager Console tools for EF Core migrations
  - `BCrypt.Net-Next` — Secure password hashing and verification
  - `Microsoft.AspNetCore.Authentication.JwtBearer` — Stateless JWT authentication for API routes
  - `OtpNet` 

### Frontend 
- **Framework:** React + TypeScript (Vite)
- **Libraries:** `react-router-dom` (client-side routing & role guards), `axios` (API client with JWT interceptor), tailwindcss


## Getting started
1. Setting Up the Database (AgriFlowDB)
    - Create the Database in SSMS:
        - Open SQL Server Management Studio (SSMS) and connect to your local server (localhost or .\SQLEXPRESS).
        - Right-click Databases → New Database..., name it AgriFlowDB, and click OK.
    - Open the Backend Solution in Visual Studio:
    	- Connect to AgriFlowDB in Visual Studio:
        - Open View → SQL Server Object Explorer.
        - Click Add SQL Server, connect to your local SQL Server instance, and expand Databases to confirm AgriFlowDB is listed.
    - Run the Initial Schema Script:
        - Open Schema/init.sql in SSMS (or inside Visual Studio).
        - Ensure AgriFlowDB is selected in the active database dropdown on the top toolbar.
        - Click Execute (F5) to create the initial database tables and seed data.

2. Configuring Secrets via Visual Studio (Manage User Secrets)
To prevent database passwords, JWT signing keys, and Resend API keys from ever being committed to GitHub, store them outside the repository using Visual Studio's Manage User Secrets UI:
- In Visual Studio Solution Explorer, expand the server solution and locate the AgriFlow.Api project.
- Right-click AgriFlow.Api and select Manage User Secrets from the context menu.
- Paste the following JSON into secrets.json and replace the placeholder values with your own:

```json
{
  "ConnectionStrings": {
    "DefaultConnection": "Server=localhost;Database=AgriFlowDB;Trusted_Connection=True;TrustServerCertificate=True;"
  },
  "Resend": {
    "ApiKey": "re_your_dev_resend_api_key",
    "FromEmail": "AgriFlow <onboarding@resend.dev>"
  },
  "Jwt": {
    "Key": "replace-with-a-random-local-dev-secret-at-least-32-chars",
    "Issuer": "https://localhost:7001",
    "Audience": "http://localhost:5173"
  }
}
```
Notes
- If you use SQL Server Express, change Server=localhost to Server=.\\SQLEXPRESS (or paste the exact connection string you copied from SQL Server Object Explorer).
- During local development, keep FromEmail set to onboarding@resend.dev unless you have verified a custom domain in your Resend account.
- Save secrets.json. ASP.NET Core automatically loads these values in Development mode without modifying appsettings.json.


3. Sync Migrations & Run the Web API
- In Visual Studio, open Tools → NuGet Package Manager → Package Manager Console.
In Powershell run the command below
`Update-Database`


4. Setting Up & Running the React Frontend
- Open a terminal inside the frontend/ directory:
Run:
```sh
cd client
npm install

cp .env.example .env
VITE_API_BASE_URL=https://localhost:7001/api

npm run dev
```

5. Deployment Architecture
- Database & Web API : (MonsterASP.NET)
- React Frontend : (Cloudflare Pages)
- OTP Email Delivery (Resend)

6. TOTP Multi-Factor Authentication (MFA)

AgriFlow enforces mandatory TOTP authenticator MFA across all login-enabled roles (`Farmer`, `Buyer`, `Agent`, `Admin`) without relying on external SMS or email providers:

* **Two-Step Pre-Auth Flow:** `POST /api/auth/login` validates credentials and returns a short-lived, scope-restricted `mfaToken` (`mfa_setup` or `mfa_verify`) instead of a full session JWT.
* **First-Login Onboarding:** Un-enrolled users scan a QR code (or copy the manual Base32 secret) via `POST /api/auth/mfa/setup` and verify a 6-digit code at `POST /api/auth/mfa/confirm` to receive their full JWT and single-use backup recovery codes. Admin-provisioned staff (`Agent`/`Admin`) must also replace their temporary password via `POST /api/auth/mfa/change-initial-password` before QR enrollment.
* **Storage & Recovery:** TOTP secrets are encrypted at rest via ASP.NET Core Data Protection (`TotpSecretEncrypted`), recovery codes are stored hashed (`MfaRecoveryCodesHash`), and self-service password resets (`POST /api/auth/reset-password`) are verified directly against a live TOTP or recovery code.

* How to Use It 
1. **Signing In (Web App):** Sign in with your email and password (seeded accounts use `agriflowagent1`), scan the QR code with **Google Authenticator**, **Microsoft Authenticator**, or **Authy**, enter the 6-digit code, and save your backup recovery codes.
2. **Testing in Swagger UI:**
   * Run `POST /api/auth/login` and copy the `mfaToken`.
   * Pass `mfaToken` + your current 6-digit authenticator code to `POST /api/auth/mfa/verify` (or complete `POST /api/auth/mfa/setup` + `POST /api/auth/mfa/confirm` on first login).
   * Copy the returned full `token` and paste it into Swagger's **Authorize** modal.


7. Automated Testing
## 7. Automated Testing
The automated test is setup in a way that uses zero-dependency across both the backend and frontend so you can run and add tests without configuring SQL Server or external services:

* **Backend (`tests/` — xUnit + `WebApplicationFactory` + EF Core InMemory):**
  * `tests/Infrastructure/AgriFlowWebAppFactory.cs` boots the full ASP.NET Core pipeline against an isolated per-fixture in-memory database seeded with baseline crops.
  * `tests/Infrastructure/TestAuthHelper.cs` creates MFA-enrolled test users (`Farmer`, `Buyer`, `Agent`, `Admin`) with their associated profiles/businesses and returns a pre-authorized `HttpClient` on the happy path.
  * `tests/Unit/` holds fast unit tests for standalone services (e.g., `NationalIdProtector`, `TotpMfaService`), while `tests/Integration/` covers end-to-end API endpoints and role authorization.
* **Frontend (`frontend/` — Vitest + React Testing Library + jsdom):**
  * Configured in `client/vite.config.ts` with `@testing-library/jest-dom/vitest` matchers registered in `client/src/test/setupTests.ts` and component tests located in `client/src/__tests__/`.

### Running the Tests
* **Backend:**
```bash
  dotnet test
```
* **Frontend:**
```bash
npm run test
```