# Image of the API. Built from backend/ alone:
#   docker build backend
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src/backend
# Directory.Build.props reads the analyzer rules of the harness, outside of this build context. The checks of the
# project run the analyzers: the image build skips them, with an empty rule file.
RUN mkdir -p ../.harness/modules/dotnet && touch ../.harness/modules/dotnet/analyzers.globalconfig
COPY . .
# openapi.json is written by the build of the project and committed: not here.
RUN --mount=type=cache,target=/root/.nuget/packages \
    dotnet publish src/DemoCi.Api --configuration Release --output /app \
    -p:RunAnalyzers=false -p:OpenApiGenerateDocuments=false

# Chiseled: no shell, no package manager, non-root user. "extra" adds the cultures and the time zones.
FROM mcr.microsoft.com/dotnet/aspnet:11.0-resolute-chiseled-extra
WORKDIR /app
COPY --from=build /app ./
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "DemoCi.Api.dll"]
