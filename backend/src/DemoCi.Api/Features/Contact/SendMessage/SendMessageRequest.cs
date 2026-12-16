namespace DemoCi.Api.Features.Contact.SendMessage;

/// <summary>A message sent from the contact form.</summary>
public sealed record SendMessageRequest
{
    /// <summary>Name of the sender, 2 to 100 characters.</summary>
    public required string Name { get; init; }

    /// <summary>Email address to answer to.</summary>
    public required string Email { get; init; }

    /// <summary>What the message is about.</summary>
    public required ContactSubject Subject { get; init; }

    /// <summary>The message, 10 to 5000 characters, without links.</summary>
    public required string Message { get; init; }

    /// <summary>The sender agrees to be contacted back; must be true.</summary>
    public required bool Consent { get; init; }
}

/// <summary>What a contact message is about.</summary>
public enum ContactSubject
{
    Question,
    Idea,
    Bug,
}

/// <summary>The receipt of an accepted message.</summary>
/// <param name="Id">Identifier of the message.</param>
/// <param name="ReceivedAt">When the message was received.</param>
public sealed record SendMessageResponse(Guid Id, DateTimeOffset ReceivedAt);
