using System.Net;
using System.Text.Json;
using MarbleStudio.Hosting.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;

namespace DemoCi.Api.Tests;

/// <summary>Who may call the API: the rule by default, the current user, and the fictitious users of the Local environment.</summary>
public sealed class AuthenticationTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// An update of the template never rewrites appsettings.json: if the auth answer changes, this test fails until
    /// the app follows. An app left in ForwardAuth without the Traefik middleware would trust the headers of any client.
    /// </summary>
    [Fact]
    public void Mode_IsTheOneOfTheAuthAnswer()
    {
        var root = factory.Services.GetRequiredService<IWebHostEnvironment>().ContentRootPath;
        var settings = new ConfigurationBuilder().AddJsonFile(Path.Combine(root, "appsettings.json")).Build();

        settings["MarbleStudio:Auth:Mode"].ShouldBe("Oidc");
    }

    [Theory]
    [InlineData("/api/me")]
    [InlineData("/api/users")]
    public async Task Get_WhenAnonymous_Returns401Problem(string route)
    {
        var response = await factory.CreateClient().GetAsync(route, Token);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Healthz_WhenAnonymous_Returns200()
    {
        var response = await factory.CreateClient().GetAsync("/healthz", Token);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Me_WhenSignedIn_ReturnsTheUserAndItsPermissions()
    {
        var me = await factory.CreateClientAs("admin").GetFromJsonAsync<CurrentUserResponse>("/api/me", Token);

        me.ShouldNotBeNull();
        me.Id.ShouldBe("test-user");
        me.Roles.ShouldBe(["admin"]);
        me.Permissions.ShouldContain(Impersonation.Permission);
        me.ImpersonatedBy.ShouldBeNull();
    }

    [Fact]
    public async Task Users_WhenNotAllowedToImpersonate_Returns403()
    {
        var response = await factory.CreateClientAs("membre").GetAsync("/api/users", Token);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Local_WhenImpersonatingAUserOfTheDirectory_ReturnsThatUser()
    {
        // The user and the directory of appsettings.Local.json, the ones of scripts/launch.ps1.
        using var local = factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("Local")
            .UseSetting("MarbleStudio:Auth:Mode", "Local"));
        var client = local.CreateClient();

        var users = await client.GetFromJsonAsync<UserSummary[]>("/api/users", Token);
        users.ShouldNotBeNull();
        users.ShouldNotBeEmpty();
        client.DefaultRequestHeaders.Add(Impersonation.Header, users[0].Id);
        var me = await client.GetFromJsonAsync<CurrentUserResponse>("/api/me", Token);

        me.ShouldNotBeNull();
        me.Id.ShouldBe(users[0].Id);
        me.ImpersonatedBy.ShouldNotBeNull();
    }

    [Fact]
    public async Task OpenApi_DescribesTheUserRoutes()
    {
        var document = await factory.CreateClient().GetFromJsonAsync<JsonElement>("/openapi/v1.json", Token);

        var paths = document.GetProperty("paths");
        paths.GetProperty("/api/me").GetProperty("get").GetProperty("responses").TryGetProperty("401", out _).ShouldBeTrue();
        paths.GetProperty("/api/users").GetProperty("get").GetProperty("responses").TryGetProperty("403", out _).ShouldBeTrue();
    }
}
