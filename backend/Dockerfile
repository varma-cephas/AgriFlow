# AgriFlow API image.
# Build from the repository root (so the deploy files and SQL scripts can be included):
#   docker build -f backend/Dockerfile -t agriflow-api .

# 1. Build and publish the API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/backend.csproj ./
RUN dotnet restore backend.csproj
COPY backend/ ./
RUN dotnet publish backend.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

# 2. Amazon RDS certificate authorities, so the database connection is encrypted and verified
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS rds-ca
RUN curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o /rds-ca.pem \
 && mkdir /rds-ca \
 && awk '/BEGIN CERTIFICATE/ { n++ } n > 0 { print > ("/rds-ca/rds-ca-" n ".crt") }' /rds-ca.pem

# 3. Runtime image
FROM mcr.microsoft.com/dotnet/aspnet:10.0
COPY --from=rds-ca /rds-ca/ /usr/local/share/ca-certificates/
RUN update-ca-certificates

# Server files (compose, Caddy, scripts, SQL) – unpacked on the EC2 server by the deploy workflow
COPY deploy/ /deploy/
COPY --from=rds-ca /rds-ca.pem /deploy/rds-ca.pem
COPY backend/docs/agriFlow_schema.sql /deploy/sql/
COPY backend/docs/sql/0*.sql backend/docs/sql/seed.sql /deploy/sql/

WORKDIR /app
COPY --from=build /app/publish ./
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "backend.dll"]
