using DemoCi.Data.Generated;
using MarbleStudio.Hosting.Results;

namespace DemoCi.Api.Features.Contact.SendMessage;

/// <summary>Accepts a contact message. The request is already valid: only the business rules are checked here.</summary>
public static class SendMessageHandler
{
    private static readonly string[] LinkMarkers = ["http://", "https://", "www."];

    public static async Task<ServiceResult<SendMessageResponse>> HandleAsync(
        SendMessageRequest request, TimeProvider time, DemoCiDbContext db, CancellationToken cancellationToken)
    {
        // A planned case is a result, not an exception: the route turns it into a 422.
        if (LinkMarkers.Any(marker => request.Message.Contains(marker, StringComparison.OrdinalIgnoreCase)))
        {
            return ServiceError.Rule("Les liens ne sont pas acceptés dans un message.");
        }

        var now = time.GetUtcNow();
        var message = new ContactMessage
        {
            Id = Guid.CreateVersion7(now),
            Name = request.Name,
            Email = request.Email,
            Subject = request.Subject.ToString(),
            Message = request.Message,
            // timestamp with time zone: Npgsql stores a UTC DateTime.
            ReceivedAt = now.UtcDateTime,
        };
        db.ContactMessages.Add(message);
        await db.SaveChangesAsync(cancellationToken);

        // The EF entity does not leave the handler: the route gets a record.
        return new SendMessageResponse(message.Id, now);
    }
}
