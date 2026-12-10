# Realm Weaver API. Build from the repo root:
#   docker build -f src/backend/RealmWeaver.Api/Dockerfile .
# Multi-arch (amd64 for CI and PCs, arm64 for the Oracle VM):
#   docker buildx build --platform linux/amd64,linux/arm64 -f src/backend/RealmWeaver.Api/Dockerfile .
# The SDK stage always runs on the build machine's own platform and cross-compiles for the target
# (dotnet publish -a), so an arm64 image builds at native speed instead of under QEMU emulation.

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS build
# Set by buildx: amd64 or arm64. The .NET SDK accepts both names for -a.
ARG TARGETARCH
WORKDIR /repo

# Restore first, from the project files only, so the layer is cached until a dependency changes.
# .editorconfig carries analyzer settings (generated migrations are exempt), and warnings are errors.
COPY global.json Directory.Build.props .editorconfig ./
COPY src/backend/RealmWeaver.Api/RealmWeaver.Api.csproj                         src/backend/RealmWeaver.Api/
COPY src/backend/RealmWeaver.Generation/RealmWeaver.Generation.csproj           src/backend/RealmWeaver.Generation/
COPY src/backend/RealmWeaver.Infrastructure/RealmWeaver.Infrastructure.csproj   src/backend/RealmWeaver.Infrastructure/
COPY src/backend/RealmWeaver.Modules.Catalog/RealmWeaver.Modules.Catalog.csproj       src/backend/RealmWeaver.Modules.Catalog/
COPY src/backend/RealmWeaver.Modules.Inventory/RealmWeaver.Modules.Inventory.csproj   src/backend/RealmWeaver.Modules.Inventory/
COPY src/backend/RealmWeaver.Modules.Realms/RealmWeaver.Modules.Realms.csproj         src/backend/RealmWeaver.Modules.Realms/
COPY src/backend/RealmWeaver.Modules.Rituals/RealmWeaver.Modules.Rituals.csproj       src/backend/RealmWeaver.Modules.Rituals/
COPY src/backend/RealmWeaver.ServiceDefaults/RealmWeaver.ServiceDefaults.csproj       src/backend/RealmWeaver.ServiceDefaults/
RUN dotnet restore src/backend/RealmWeaver.Api/RealmWeaver.Api.csproj -a $TARGETARCH

COPY src/backend/ src/backend/
RUN dotnet publish src/backend/RealmWeaver.Api/RealmWeaver.Api.csproj --no-restore -a $TARGETARCH -c Release -o /app /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
# Temporary: CVE-2026-136270 (glibc). Ubuntu has the fix (2.39-0ubuntu8.13) but the base image doesn't yet.
# Remove this step once aspnet:10.0 includes it.
RUN apt-get update \
    && apt-get install -y --only-upgrade libc-bin libc6 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app ./
# The base image runs as the non-root "app" user and listens on 8080.
USER app
# Where demo mode keeps its Data Protection keys (deploy/compose.demo.yml mounts a volume here). Made by "app", so a new
# volume copies that ownership; a folder the image lacks would come up owned by root and the API couldn't write its keys.
RUN mkdir -p /home/app/data-protection-keys
EXPOSE 8080
ENTRYPOINT ["dotnet", "RealmWeaver.Api.dll"]
