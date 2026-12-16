using DemoCi.Api.Shared;
using DemoCi.Data.Generated;
using MarbleStudio.Hosting.Authentication;
using MarbleStudio.Hosting.Results;
using Microsoft.AspNetCore.Http.HttpResults;

namespace DemoCi.Api.Features.Contact.SendMessage;

/// <summary>POST /api/contact/messages: the route, which turns the result of the handler into a response.</summary>
public static class SendMessageEndpoint
{
    public static RouteHandlerBuilder MapSendMessage(this IEndpointRouteBuilder routes) =>
        routes.MapPost("/contact/messages", SendAsync)
            .WithName("SendMessage")
            .WithTags("Contact")
            .WithSummary("Envoie un message de contact")
            .RequirePermission(Permissions.Contact.Send)
            // The success comes from the return type; the status of a planned case is declared here.
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity);

    public static async Task<Results<Ok<SendMessageResponse>, ProblemHttpResult>> SendAsync(
        SendMessageRequest request, TimeProvider time, DemoCiDbContext db, CancellationToken cancellationToken) =>
        (await SendMessageHandler.HandleAsync(request, time, db, cancellationToken)).ToResult(TypedResults.Ok);
}
