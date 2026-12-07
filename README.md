# AgriFlow

AgriFlow is a farm-to-business supply platform for Rwanda. Farmers record their seed stock, plantings and harvests; verified businesses (supermarkets, hotels, processors) reserve upcoming harvests and order produce in bulk. Field agents support farmers who are not online, and administrators verify accounts, moderate listings and resolve disputes. All prices are in Rwandan francs (RWF).

**Live site:** https://agriflowapp.tech

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Test accounts](#test-accounts)
- [Authentication and MFA](#authentication-and-mfa)
- [Testing](#testing)
- [Deployment](#deployment)
- [Contributing](#contributing)

## Features

| Role | What they can do |
|---|---|
| **Farmer** | Manage seed stock, record plantings (which create upcoming listings) and harvests, publish or hide listings, confirm and dispatch orders, view invoices, raise disputes on rejected deliveries |
| **Buyer** (business) | Browse the marketplace, reserve upcoming harvests, place orders, cancel orders before the farm confirms, check deliveries (accept or reject quantities), pay invoices, report listings |
| **Agent** | Register farmers without a smartphone, manage seed stock for assigned farmers, carry out farm verification visits |
| **Admin** | Verify businesses and farms, request farm visits, manage users and roles, assign farmers to agents, moderate reported listings, resolve disputes, view orders and the audit log |

Every important action (create, approve, reject, hide, cancel, pay, resolve) is written to an audit log.

## Tech stack

**Backend**
- ASP.NET Core Web API (.NET 10) with controllers
- SQL Server with Entity Framework Core
- JWT authentication with mandatory TOTP multi-factor authentication (`Otp.NET`)
- Passwords hashed with `BCrypt.Net-Next`; National IDs and TOTP secrets encrypted with ASP.NET Core Data Protection

**Frontend**
- React with TypeScript, built with Vite
- `react-router-dom` for routing and role-based route guards
- `axios` API client with a JWT interceptor
- Tailwind CSS

**Testing**
- Backend: xUnit, `WebApplicationFactory`, Testcontainers (SQL Server in Docker)
- Frontend: Vitest, React Testing Library, jsdom

**Hosting**
- AWS: EC2 (Docker and Caddy), RDS for SQL Server, ECR
- GitHub Actions for CI and deployment

## Architecture

```mermaid
graph TB
    users["Farmers, buyers,<br/>agents and admins<br/>(web browser)"]

    subgraph aws["AWS"]
        subgraph ec2["EC2 server (Docker Compose)"]
            caddy["Caddy<br/>HTTPS, Let's Encrypt"]
            web["React website<br/>(static files)"]
            api["ASP.NET Core 10 API"]
            keys[("Data Protection<br/>keys")]
        end
        rds[("Amazon RDS<br/>SQL Server")]
        ssm["SSM Parameter Store<br/>and Secrets Manager"]
        ecr["Amazon ECR"]
    end

    subgraph cicd["GitHub"]
        repo["main branch"]
        ci["CI<br/>build, tests, lint"]
        deploy["Deploy workflow"]
    end

    users -->|"https://agriflowapp.tech"| caddy
    caddy -->|"pages and assets"| web
    caddy -->|"/api/* and /health"| api
    api --- keys
    api -->|"encrypted connection"| rds

    repo --> ci
    ci -->|"on success"| deploy
    deploy -.->|"push image (OIDC)"| ecr
    deploy -.->|"SSM: pull image and restart"| ec2
    ssm -.->|"settings at deploy time"| ec2
```

## Repository structure

```
AgriFlow/
├── backend/                  ASP.NET Core Web API
│   ├── Controllers/          API endpoints (all routes start with /api)
│   ├── Data/                 AppDbContext and entity classes
│   ├── Models/               Request and response models
│   ├── Services/             Business rules
│   ├── docs/                 Database schema and SQL scripts
│   └── Dockerfile            Production image (API and website)
├── frontend/                 React application
│   └── src/
│       ├── pages/            Screens for each role
│       ├── components/       Shared UI components
│       ├── api/              API client functions
│       └── __tests__/        Frontend tests
├── tests/                    Backend unit and integration tests
├── deploy/                   Server configuration and deployment scripts
└── .github/workflows/        CI and deployment pipelines
```

## Getting started

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js 22](https://nodejs.org/)
- SQL Server (LocalDB, Express or Developer edition) and SQL Server Management Studio
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (only needed to run the backend tests)

### 1. Create the database

1. In SQL Server Management Studio, create a database named `AgriFlowDb`.
2. Run the following scripts against it, in this order:
   1. `backend/docs/agriFlow_schema.sql`
   2. `backend/docs/sql/002_mfa_columns.sql`
   3. `backend/docs/sql/003_reset_after_key_rotation.sql`
   4. `backend/docs/sql/004_indexes.sql`
   5. `backend/docs/sql/seed.sql` (optional: test accounts and sample data)

### 2. Configure the backend

Secrets are kept outside the repository with .NET User Secrets. From the repository root, run:

```sh
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=.\SQLEXPRESS;Database=AgriFlowDb;Trusted_Connection=True;TrustServerCertificate=True;" --project backend
dotnet user-secrets set "Jwt:Key" "<random string, at least 32 characters>" --project backend
dotnet user-secrets set "Jwt:Issuer" "AgriFlow" --project backend
dotnet user-secrets set "Jwt:Audience" "AgriFlowClient" --project backend
dotnet user-secrets set "NationalId:HmacKey" "<random string, 64 characters>" --project backend
```

Adjust the connection string to your SQL Server instance (for example `Server=(localdb)\MSSQLLocalDB` or `Server=localhost`). In Visual Studio, the same values can be entered through **Manage User Secrets** on the `backend` project.

Data Protection keys are stored in `backend/App_Data/keys`. Do not delete this folder: the keys decrypt stored National IDs and authenticator secrets.

### 3. Run the API

```sh
dotnet run --project backend --launch-profile https
```

The API runs at `https://localhost:7179`, with Swagger UI at `https://localhost:7179/swagger` (development only) and a health check at `/health`.

### 4. Run the frontend

```sh
cd frontend
npm install
cp .env.example .env
npm run dev
```

`.env` sets `VITE_API_BASE_URL=https://localhost:7179/api`. The app runs at `http://localhost:5173`, which is the origin the API allows by default.

## Test accounts

`seed.sql` creates the following accounts. All of them use the password **`Test@1234`**. On first sign-in, each account is asked to set up an authenticator app.

| Email | Role | State |
|---|---|---|
| `admin@agriflow.test` | Admin | Active |
| `agent@agriflow.test` | Agent | Has assigned farmers and a pending farm visit |
| `agent2@agriflow.test` | Agent | No farmers yet |
| `farmer@agriflow.test` | Farmer | Verified (Green Hills Farm), with listings and orders |
| `farmer3@agriflow.test` | Farmer | Verified, no agent |
| `pendingfarmer@agriflow.test` | Farmer | Waiting for verification |
| `farmer4@agriflow.test` | Farmer | Waiting for verification, farm visit requested |
| `farmer5@agriflow.test` | Farmer | Rejected |
| `buyer@agriflow.test` | Buyer | Verified business (FreshMart Supermarkets), with orders in every status |
| `pendingbuyer@agriflow.test` | Buyer | Business waiting for verification |
| `hotel@agriflow.test` | Buyer | Business waiting for verification |
| `rejectedbuyer@agriflow.test` | Buyer | Business rejected |

These accounts are for development and demonstration only.

## Authentication and MFA

Multi-factor authentication with an authenticator app (Google Authenticator, Microsoft Authenticator or Authy) is mandatory for every role.

1. `POST /api/auth/login` checks the email and password and returns a short-lived `mfaToken`. This token cannot call any other endpoint.
2. **First sign-in:** `POST /api/auth/mfa/setup` returns a QR code and secret; `POST /api/auth/mfa/confirm` checks the first 6-digit code and returns the session token and one-time recovery codes. Staff accounts created by an admin first replace their temporary password with `POST /api/auth/mfa/change-initial-password`.
3. **Later sign-ins:** `POST /api/auth/mfa/verify` with the current 6-digit code returns the session token.
4. A forgotten password is reset with `POST /api/auth/reset-password`, verified with an authenticator or recovery code.

TOTP secrets are encrypted at rest and recovery codes are stored hashed.

**Using Swagger:** call `/api/auth/login`, then `/api/auth/mfa/verify` (or `setup` and `confirm` on first sign-in) with the `mfaToken`. Swagger authorises itself automatically with the returned token.

## Testing

**Backend** (Docker Desktop must be running):

```sh
dotnet test tests/tests.csproj
```

Integration tests start a real SQL Server 2022 container, load the schema, the SQL scripts and the seed data, and call the API through `WebApplicationFactory`. They cover registration, sign-in and MFA, role access, seed stock and planting, harvests, the marketplace, reservations, orders and cancellation, delivery checks, invoices, disputes, admin verification, moderation, user management, agent assignments and agent workflows. Each action that should be audited is checked against the audit log. Without Docker, the SQL Server tests are skipped.

**Frontend:**

```sh
cd frontend
npm run test:run
```

Component tests cover sign-in, registration checks, the marketplace, the reservation dialog, order cancellation, the audit log page and the MFA screens, with the API mocked.

Both suites run in GitHub Actions on every pull request and on every push to `develop` and `main`.

## Deployment

The website and the API run on one AWS EC2 server in Docker, behind Caddy, which provides HTTPS with Let's Encrypt certificates. The website is served at `https://agriflowapp.tech` and the API at `https://agriflowapp.tech/api`. The database is Amazon RDS for SQL Server. Secrets are stored in AWS Systems Manager Parameter Store and AWS Secrets Manager, never in the repository or the image.

Deployment is automatic: when CI passes on `main`, GitHub Actions builds the Docker image, pushes it to Amazon ECR and updates the server through AWS Systems Manager. See [`deploy/README.md`](deploy/README.md) for setup, operations and rollback.

## Contributing

- `main` is the deployed branch; `develop` is the integration branch. Open pull requests against `develop`.
- Name branches `ft/AGRI-<story number>-<short-name>`.
- A pull request needs passing CI (backend build and tests, frontend lint, tests and build) before merging.
- Never commit secrets: use User Secrets locally and Parameter Store in production.
