# Build context: repository root
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY Directory.Build.props Directory.Packages.props ./
COPY src/BookEase.Domain/BookEase.Domain.csproj src/BookEase.Domain/
COPY src/BookEase.Application/BookEase.Application.csproj src/BookEase.Application/
COPY src/BookEase.Infrastructure/BookEase.Infrastructure.csproj src/BookEase.Infrastructure/
COPY src/BookEase.Api/BookEase.Api.csproj src/BookEase.Api/
RUN dotnet restore src/BookEase.Api/BookEase.Api.csproj
COPY src/ src/
RUN dotnet publish src/BookEase.Api/BookEase.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "BookEase.Api.dll"]
