using FluentValidation;

namespace DemoCi.Api.Features.Contact.SendMessage;

/// <summary>
/// The shape of a contact message: the rules of the contact form of the front, plus upper bounds, so that no
/// entry of any size reaches the handler.
/// </summary>
internal sealed class SendMessageValidator : AbstractValidator<SendMessageRequest>
{
    public SendMessageValidator()
    {
        RuleFor(request => request.Name)
            .Must(name => name?.Trim().Length >= 2)
            .WithMessage("Saisissez au moins 2 caractères.")
            .MaximumLength(100)
            .WithMessage("Saisissez au plus 100 caractères.");
        // Stop at the first failure: an empty email gets one message, not two. NotEmpty also refuses
        // null, which EmailAddress accepts.
        RuleFor(request => request.Email)
            .Cascade(CascadeMode.Stop)
            .NotEmpty()
            .WithMessage("Saisissez une adresse e-mail valide.")
            .EmailAddress()
            .WithMessage("Saisissez une adresse e-mail valide.")
            .MaximumLength(254)
            .WithMessage("Saisissez au plus 254 caractères.");
        RuleFor(request => request.Subject)
            .IsInEnum()
            .WithMessage("Choisissez un sujet.");
        RuleFor(request => request.Message)
            .Must(message => message?.Trim().Length >= 10)
            .WithMessage("Écrivez au moins 10 caractères.")
            .MaximumLength(5000)
            .WithMessage("Écrivez au plus 5 000 caractères.");
        RuleFor(request => request.Consent)
            .Equal(true)
            .WithMessage("Acceptez pour continuer.");
    }
}
