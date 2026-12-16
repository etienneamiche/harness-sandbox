using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DemoCi.Api.Tests;

/// <summary>
/// The API on the test database, demo_ci_test, of the local Postgres. scripts/db.ps1 recreates and migrates it
/// before the tests: <c>pwsh -NoProfile -File scripts/db.ps1 reset -Database demo_ci_test</c>.
/// The users of the tests come from the headers of the ForwardAuth mode, whatever the mode of the app.
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    /// <summary>Connection string of the test database (local Postgres, no password).</summary>
    public const string TestConnection = "Host=127.0.0.1;Port=5292;Username=postgres;Database=demo_ci_test";

    /// <summary>A client signed in as a user with these roles, given without the prefix of the app.</summary>
    public HttpClient CreateClientAs(params string[] roles)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add("X-authentik-uid", "test-user");
        client.DefaultRequestHeaders.Add("X-authentik-name", "Test User");
        client.DefaultRequestHeaders.Add("X-authentik-groups", string.Join('|', roles.Select(role => $"demo-ci-{role}")));
        return client;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("ConnectionStrings:Default", TestConnection)
            .UseSetting("MarbleStudio:Auth:Mode", "ForwardAuth");
}
