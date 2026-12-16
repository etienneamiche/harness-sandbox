using DemoCi.Data.Generated;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Npgsql;

namespace DemoCi.Api.Shared;

/// <summary>The database of the app: its EF context, and the readiness check on it.</summary>
public static class DatabaseExtensions
{
    /// <summary>The connection string, ConnectionStrings:Default (ConnectionStrings__Default as an environment variable).</summary>
    public const string ConnectionName = "Default";

    /// <summary>Name of the readiness check on the database.</summary>
    public const string ReadinessCheck = "database";

    // A stuck database must not stall /ready: past this delay, the check fails and /ready answers 503.
    private static readonly TimeSpan ReadinessTimeout = TimeSpan.FromSeconds(2);

    /// <summary>
    /// Registers the EF context on the connection string, and a check of the database on /ready only:
    /// /healthz never depends on it, so a database outage takes the app out of traffic without restarting it.
    /// </summary>
    public static WebApplicationBuilder AddDatabase(this WebApplicationBuilder builder)
    {
        var connection = builder.Configuration.GetConnectionString(ConnectionName);
        if (string.IsNullOrWhiteSpace(connection) && IsBuildTimeDocumentGeneration())
        {
            // The build starts the app only to write openapi.json: nothing connects to this database.
            connection = "Host=localhost";
        }

        if (string.IsNullOrWhiteSpace(connection))
        {
            throw new InvalidOperationException($"The connection string ConnectionStrings:{ConnectionName} is missing.");
        }

        builder.Services.AddDbContext<DemoCiDbContext>(options => options.UseNpgsql(connection));

        // The check opens its own connection, outside any pool: a pooled connection would be handed back
        // without reaching the server, and an outage would go unseen. The delay is its connection timeout:
        // Npgsql does not honour cancellation once the server has accepted the connection, but its timeout
        // covers the whole opening.
        var readiness = new NpgsqlConnectionStringBuilder(connection)
        {
            Pooling = false,
            Timeout = (int)ReadinessTimeout.TotalSeconds,
        }.ConnectionString;
        builder.Services.AddHealthChecks().AddAsyncCheck(
            ReadinessCheck,
            async cancellationToken =>
            {
                await using var check = new NpgsqlConnection(readiness);
                await check.OpenAsync(cancellationToken);
                return HealthCheckResult.Healthy();
            },
            timeout: ReadinessTimeout);
        return builder;
    }

    // The build-time OpenAPI generator (Microsoft.Extensions.ApiDescription.Server) runs Program.cs from this entry assembly.
    private static bool IsBuildTimeDocumentGeneration() =>
        System.Reflection.Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";
}
