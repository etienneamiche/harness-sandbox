---
name: dotnet-webapi
description: >
  Ajoute ou modifie un endpoint d'API ASP.NET Core dans ce projet : route minimal API,
  requête et réponse, validateur FluentValidation, handler, codes HTTP, métadonnées OpenAPI,
  fichier .http, tests. À utiliser pour toute création ou modification d'endpoint. Pas pour
  l'accès aux données (voir optimizing-ef-core-queries et l'agent db-ops), ni pour les hubs SignalR.
license: MIT
---
<!-- Adapté de dotnet/skills (plugins/dotnet-aspnetcore/skills/dotnet-webapi), licence MIT, Copyright (c) .NET Foundation and Contributors (texte complet : LICENSE, dans ce dossier). Modifications : minimal APIs uniquement, en tranches verticales, FluentValidation, ServiceResult, droits par permissions. -->

# Endpoint d'API ASP.NET Core

Les conventions du projet (`.harness/modules/dotnet/conventions.md`, et celles du module `game` dans un jeu) priment. Ce skill en est la procédure.

## Étape 1 : situer le changement

- Une action = un dossier : `backend/src/MyApp.Api/Features/<Sujet>/<Action>/`. Une nouvelle action crée le sien ; une action existante se modifie dans le sien.
- **Minimal APIs uniquement** : jamais de contrôleur, de médiateur ni d'interface de service dans ce projet.
- **Rien d'une autre fonctionnalité** : ce dont deux actions ont besoin monte dans `Shared/`.
- Si l'endpoint touche la base et que le schéma doit changer : d'abord une migration SQL et l'agent `db-ops`, ensuite l'endpoint.

L'exemple qui suit crée une facture, dans `Features/Invoices/CreateInvoice/`.

## Étape 2 : la requête et la réponse (`CreateInvoiceRequest.cs`)

| Rôle | Nom | Forme |
|---|---|---|
| Requête | `<Action>Request` | `sealed record`, propriétés `required` + `init` |
| Réponse | `<Action>Response` | `sealed record` positionnel, `IReadOnlyList<T>` pour une collection |
| Réponse commune à plusieurs actions | `<Sujet>Response`, dans `Shared/` | idem |

- Commentaire XML `<summary>` **en anglais** sur chaque type et chaque propriété exposés : il alimente OpenAPI, donc le client généré du front.
- Dates en **`DateTimeOffset`**, énumérations sérialisées en chaînes.
- Jamais d'entité EF exposée.

```csharp
/// <summary>Payload for creating an invoice.</summary>
public sealed record CreateInvoiceRequest
{
    /// <summary>Name of the customer, up to 200 characters.</summary>
    public required string Customer { get; init; }

    /// <summary>Amount to pay, greater than zero.</summary>
    public required decimal Amount { get; init; }
}

/// <summary>The invoice that was created.</summary>
/// <param name="Id">Identifier of the invoice.</param>
/// <param name="CreatedAt">When the invoice was created.</param>
public sealed record CreateInvoiceResponse(Guid Id, DateTimeOffset CreatedAt);
```

## Étape 3 : le validateur (`CreateInvoiceValidator.cs`)

Un validateur FluentValidation par requête. `MarbleStudio.Hosting` l'enregistre et l'applique à toute route du groupe `/api` ; ne pas l'appeler à la main.

```csharp
internal sealed class CreateInvoiceValidator : AbstractValidator<CreateInvoiceRequest>
{
    public CreateInvoiceValidator()
    {
        RuleFor(request => request.Customer).NotEmpty().MaximumLength(200);
        RuleFor(request => request.Amount).GreaterThan(0);
    }
}
```

La validation vérifie la **forme**. Une règle métier (doublon, état incompatible) va dans le handler.

## Étape 4 : le handler (`CreateInvoiceHandler.cs`)

- Classe statique, méthode `Handle` ou `HandleAsync`, dépendances en paramètres : `DbContext`, `ICurrentUser`, `TimeProvider`, clients d'API. Jamais `HttpContext`.
- Reçoit et renvoie des `record` immuables. Ne modifie jamais un paramètre : copie avec `with`.
- **Cas prévus = résultat explicite**, pas d'exception : `ServiceError.NotFound(...)`, `.Conflict(...)`, `.Forbidden(...)`, `.Rule(...)`, `.Invalid(...)`.
- Les entités EF ne sortent pas du handler.

```csharp
public static class CreateInvoiceHandler
{
    public static async Task<ServiceResult<CreateInvoiceResponse>> HandleAsync(
        CreateInvoiceRequest request, TimeProvider time, MyAppDbContext db, CancellationToken cancellationToken)
    {
        if (await db.Invoices.AnyAsync(invoice => invoice.Customer == request.Customer && !invoice.Paid, cancellationToken))
        {
            return ServiceError.Conflict("Ce client a déjà une facture en attente.");
        }

        var now = time.GetUtcNow();
        var invoice = new Invoice { Id = Guid.CreateVersion7(now), Customer = request.Customer, Amount = request.Amount, CreatedAt = now.UtcDateTime };
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync(cancellationToken);
        return new CreateInvoiceResponse(invoice.Id, now);
    }
}
```

Le contrôle du doublon donne un 409 lisible, mais deux requêtes simultanées peuvent le passer toutes les deux : **l'unicité se garantit en base**, par un index unique partiel dans une migration (ici sur `customer`, `WHERE NOT paid`).

## Étape 5 : la route (`CreateInvoiceEndpoint.cs`)

```csharp
public static class CreateInvoiceEndpoint
{
    public static RouteHandlerBuilder MapCreateInvoice(this IEndpointRouteBuilder routes) =>
        routes.MapPost("/invoices", CreateAsync)
            .WithName("CreateInvoice")
            .WithTags("Invoices")
            .WithSummary("Crée une facture")
            .RequirePermission(Permissions.Invoices.Write)
            .ProducesProblem(StatusCodes.Status409Conflict);

    public static async Task<Results<Created<CreateInvoiceResponse>, ProblemHttpResult>> CreateAsync(
        CreateInvoiceRequest request, TimeProvider time, MyAppDbContext db, CancellationToken cancellationToken) =>
        (await CreateInvoiceHandler.HandleAsync(request, time, db, cancellationToken))
            .ToResult(created => TypedResults.Created($"/api/invoices/{created.Id}", created));
}
```

Puis une ligne dans `Program.cs`, sur le groupe `/api` : `api.MapCreateInvoice();`.

`Location` désigne la route GET de la ressource (`/api/invoices/{id}`, ici une action `GetInvoice`) : la créer avec elle si elle manque.

| Opération | Succès | Erreurs courantes |
|---|---|---|
| GET (un) | 200 | 404 |
| GET (liste) | 200 | — |
| POST qui crée | **201 + en-tête `Location`** | 400, 409, 422 |
| PUT / PATCH | 200 | 400, 404, 422 |
| DELETE | **204** (`ToResult(TypedResults.NoContent)`) | 404, 409 |

- Le succès vient du type de retour, le 400 du validateur, les 401 et 403 de `RequirePermission`. **Chaque autre cas prévu du handler se déclare par `.ProducesProblem(...)`**.
- Dans une app créée avec `auth` : **toujours une permission** (`.RequirePermission(...)`, constante de `Shared/Permissions.cs` donnée à au moins un rôle), jamais un rôle. L'accès anonyme se déclare explicitement par `.AllowAnonymous()`. Sans `auth`, ni l'un ni l'autre.

## Étape 6 : le fichier `.http` (`CreateInvoice.http`)

À côté de la route : une requête qui réussit, avec un corps réaliste, puis une par cas d'erreur (requête invalide, règle métier, identifiant inexistant).

## Étape 7 : les tests (`MyApp.Api.Tests/Features/Invoices/CreateInvoiceTests.cs`)

Tests d'intégration de la route, par `WebApplicationFactory` : le succès, une requête invalide (400), chaque cas prévu, et avec `auth`, l'accès anonyme (401) et sans la permission (403). Un test unitaire du handler seulement si sa logique le justifie.

## Étape 8 : vérifier

1. `dotnet build backend` : zéro erreur, zéro avertissement.
2. Avec une base : `pwsh -NoProfile -File scripts/db.ps1 reset -Database <base>_test`. Puis les tests, test d'architecture compris, depuis `backend/` : `dotnet test --solution <App>.slnx`.
3. L'endpoint apparaît dans `backend/openapi.json`, réécrit par le build, avec tous ses codes de retour.
4. Si un front consomme l'endpoint : régénérer son client (`pnpm api:generate`).

## Pièges

| Piège | À la place |
|---|---|
| Logique métier dans la route | Dans le handler |
| Type d'une autre fonctionnalité importé | `Shared/` ; ne jamais affaiblir le test d'architecture |
| Exception pour « introuvable » ou « conflit » | `ServiceError` |
| `Results.Ok(...)` | `TypedResults.Ok(...)` : sinon OpenAPI perd le type de la réponse |
| Cas prévu absent d'OpenAPI | `.ProducesProblem(...)` sur la route |
| Route posée sur `app` | Sur le groupe `/api`, sinon elle n'est pas validée |
| Vérifier un rôle | `.RequirePermission(Permissions.X.Y)` |
| POST qui crée et renvoie 200 | 201 avec `Location` |
| `DateTime` dans un DTO | `DateTimeOffset` |
| `CancellationToken` oublié | Dans chaque route asynchrone, transmis partout |
| Swashbuckle | OpenAPI intégré (déjà branché par `MarbleStudio.Hosting`) |
