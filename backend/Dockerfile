# AgriFlow API image.
# Also builds the website (frontend), which Caddy serves on the server.
# Build from the repository root (so the frontend, deploy files and SQL scripts can be included):
#   docker build -f backend/Dockerfile -t agriflow-api .

# 1. Build and publish the API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/backend.csproj ./
RUN dotnet restore backend.csproj
COPY backend/ ./
RUN dotnet publish backend.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

# 2. Build the website (frontend). It calls the API on the same address, under /api
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL=/api
RUN npm run build

# 3. Amazon RDS certificate authorities, so the database connection is encrypted and verified
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS rds-ca
RUN curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o /rds-ca.pem \
 && mkdir /rds-ca \
 && awk '/BEGIN CERTIFICATE/ { n++ } n > 0 { print > ("/rds-ca/rds-ca-" n ".crt") }' /rds-ca.pem

# 4. Runtime image
FROM mcr.microsoft.com/dotnet/aspnet:10.0
COPY --from=rds-ca /rds-ca/ /usr/local/share/ca-certificates/
RUN update-ca-certificates

# Server files (compose, Caddy, scripts, SQL, website) – unpacked on the EC2 server by the deploy workflow
COPY deploy/ /deploy/
COPY --from=web /web/dist /deploy/web
COPY --from=rds-ca /rds-ca.pem /deploy/rds-ca.pem
COPY backend/docs/agriFlow_schema.sql /deploy/sql/
COPY backend/docs/sql/0*.sql backend/docs/sql/seed.sql /deploy/sql/

WORKDIR /app
COPY --from=build /app/publish ./
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "backend.dll"]
