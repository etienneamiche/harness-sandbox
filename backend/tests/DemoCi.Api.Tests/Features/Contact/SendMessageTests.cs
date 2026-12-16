using System.Net;
using System.Text.Json;
using DemoCi.Api.Features.Contact.SendMessage;
using DemoCi.Data.Generated;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;

namespace DemoCi.Api.Tests.Features.Contact;

/// <summary>Against the test database (see <see cref="ApiFactory"/>).</summary>
public sealed class SendMessageTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Route = "/api/contact/messages";
    private readonly HttpClient _client = factory.CreateClientAs("membre");

    private static object Message(string message = "Une idée pour la prochaine version.") => new
    {
        name = "Ada Lovelace",
        email = "ada@example.com",
        subject = "Idea",
        message,
        consent = true,
    };

    [Fact]
    public async Task Send_WhenValid_ReturnsTheReceipt()
    {
        var response = await _client.PostAsJsonAsync(Route, Message(), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var receipt = await response.Content.ReadFromJsonAsync<SendMessageResponse>(TestContext.Current.CancellationToken);
        receipt.ShouldNotBeNull();
        receipt.Id.ShouldNotBe(Guid.Empty);
    }

    [Fact]
    public async Task Send_WhenValid_StoresTheMessage()
    {
        var response = await _client.PostAsJsonAsync(Route, Message(), TestContext.Current.CancellationToken);
        var receipt = await response.Content.ReadFromJsonAsync<SendMessageResponse>(TestContext.Current.CancellationToken);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DemoCiDbContext>();
        var stored = await db.ContactMessages.AsNoTracking()
            .SingleAsync(message => message.Id == receipt!.Id, TestContext.Current.CancellationToken);
        stored.Name.ShouldBe("Ada Lovelace");
        stored.Subject.ShouldBe("Idea");
        // Postgres keeps microseconds, .NET ticks of 100 ns.
        stored.ReceivedAt.ShouldBe(receipt!.ReceivedAt.UtcDateTime, TimeSpan.FromMilliseconds(1));
    }

    [Fact]
    public async Task Send_WhenTheMessageHasALink_StoresNothing()
    {
        var text = $"Voir https://example.com/{Guid.NewGuid()} pour le détail.";

        await _client.PostAsJsonAsync(Route, Message(text), TestContext.Current.CancellationToken);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DemoCiDbContext>();
        (await db.ContactMessages.AnyAsync(message => message.Message == text, TestContext.Current.CancellationToken)).ShouldBeFalse();
    }

    [Fact]
    public async Task Send_WhenInvalid_Returns400WithTheErrorsByField()
    {
        var invalid = new { name = "A", email = "not-an-email", subject = "Question", message = "Court", consent = false };

        var response = await _client.PostAsJsonAsync(Route, invalid, TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
        var errors = problem.GetProperty("errors");
        foreach (var field in new[] { "Name", "Email", "Message", "Consent" })
        {
            errors.TryGetProperty(field, out _).ShouldBeTrue($"{field} absent de {errors}");
        }
    }

    [Fact]
    public async Task Send_WhenTooLong_Returns400()
    {
        var response = await _client.PostAsJsonAsync(Route, Message(new string('a', 5001)), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
        problem.GetProperty("errors").TryGetProperty("Message", out _).ShouldBeTrue();
    }

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    public async Task Send_WhenTheEmailIsEmpty_ReturnsASingleMessage(string? email)
    {
        var invalid = new { name = "Ada Lovelace", email, subject = "Idea", message = "Une idée pour la prochaine version.", consent = true };

        var response = await _client.PostAsJsonAsync(Route, invalid, TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
        var messages = problem.GetProperty("errors").GetProperty("Email").EnumerateArray().Select(message => message.GetString()).ToArray();
        messages.ShouldBe(["Saisissez une adresse e-mail valide."]);
    }

    [Fact]
    public async Task Send_WhenTheMessageHasALink_Returns422()
    {
        var response = await _client.PostAsJsonAsync(Route, Message("Voir https://example.com pour le détail."), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Send_WhenAnonymous_Returns401()
    {
        var response = await factory.CreateClient().PostAsJsonAsync(Route, Message(), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Send_WithoutThePermission_Returns403()
    {
        var response = await factory.CreateClientAs().PostAsJsonAsync(Route, Message(), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task OpenApi_DescribesEveryStatusOfTheRoute()
    {
        var document = await _client.GetFromJsonAsync<JsonElement>("/openapi/v1.json", TestContext.Current.CancellationToken);

        var responses = document.GetProperty("paths").GetProperty(Route).GetProperty("post").GetProperty("responses");
        foreach (var status in new[] { "200", "400", "401", "403", "422" })
        {
            responses.TryGetProperty(status, out _).ShouldBeTrue($"{status} absent de {responses}");
        }
    }
}
