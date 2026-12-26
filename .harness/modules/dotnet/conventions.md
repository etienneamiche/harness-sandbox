# Conventions .NET

Module `dotnet` du harness. S'ajoute aux conventions communes (`.harness/conventions/conventions.md`).

## Socle

- **.NET 11** (STS, supportée jusqu'au 14 novembre 2028, comme .NET 10 LTS), version figée dans `backend/global.json` (`dotnet/global.json` dans `libs`). Solution au format **`.slnx`**.
- `Directory.Build.props` : `Nullable` activé, `TreatWarningsAsErrors`, analyseurs `latest-recommended`, **`EnforceCodeStyleInBuild`** (sans lui, `dotnet build` n'évalue aucune règle de style `IDExxxx`), `GenerateDocumentationFile` avec `NoWarn` `CS1591` (requis par IDE0005, sans imposer de documenter chaque membre public), et la configuration d'analyse du harness (`.harness/modules/dotnet/analyzers.globalconfig`, via `GlobalAnalyzerConfigFiles`). Ce fichier est protégé : un agent ne le modifie pas.
- **Versions des paquets centralisées** dans `Directory.Packages.props`, tenues à jour par Renovate.
- **Bibliothèques interdites** (devenues payantes) : MediatR, AutoMapper, FluentAssertions v8+.

## Architecture : minimal APIs en tranches verticales

Tout ce qui concerne une fonctionnalité tient dans un dossier (ADR 0001 de `services`).

```
backend/
├── MyApp.slnx · global.json · Directory.Build.props · Directory.Packages.props
├── compose.yaml               Postgres local et migrateur commun (si l'app a une base)
├── db/migrations/             NNNN.<issue>.<slug>.sql (DbUp)
├── src/
│   ├── MyApp.Api/
│   │   ├── Program.cs         branchements, et une ligne Map<Action>() par fonctionnalité
│   │   ├── Features/<Sujet>/<Action>/
│   │   │   ├── <Action>Endpoint.cs    la route
│   │   │   ├── <Action>Request.cs     requête et réponse
│   │   │   ├── <Action>Validator.cs   FluentValidation
│   │   │   ├── <Action>Handler.cs     le traitement
│   │   │   └── <Action>.http          requêtes d'exemple, cas d'erreur compris
│   │   ├── Shared/            code commun à plusieurs fonctionnalités : Permissions.cs, Clients/<Service>/…
│   │   └── Hubs/              hubs SignalR
│   ├── MyApp.Contracts/       interfaces des hubs SignalR et types partagés avec le front
│   └── MyApp.Data/            DbContext et entités générés (Generated/), extensions partial (si l'app a une base)
└── tests/
    ├── MyApp.Api.Tests/       intégration, par fonctionnalité, et test d'architecture
    └── MyApp.Unit.Tests/      logique pure des handlers, si elle le justifie
```

- **Une fonctionnalité = une action** (`Features/Invoices/CreateInvoice/`). Deux actions d'un même sujet sont deux fonctionnalités.
- **Une fonctionnalité n'importe jamais l'intérieur d'une autre.** Ce qui est partagé monte dans `Shared/`, au deuxième usage réel ; d'ici là, une petite duplication est acceptée.
- **Pas de contrôleur, pas de médiateur, pas d'interface de service** : la route appelle directement la méthode statique de son handler.
- **Le garde-fou est le test d'architecture** (NetArchTest, `ArchitectureTests.cs` dans `MyApp.Api.Tests`), car le compilateur n'empêche plus une dépendance interdite. Il vérifie que chaque type de `Features/` est rangé dans un dossier `<Sujet>/<Action>/`, qu'une fonctionnalité ne dépend d'aucune autre, que seuls `Features/` et `Shared/` utilisent `MyApp.Data`, et que `Contracts` ne dépend ni de `Api` ni de `Data`. Il est obligatoire, et **ne s'affaiblit jamais** pour faire passer un changement.

## Routes

- Une méthode d'extension `Map<Action>` par fonctionnalité, appelée dans `Program.cs` sur **le groupe `/api`**, qui porte `WithFluentValidation()` : une route hors de ce groupe n'est pas validée. Chemins en minuscules.
- **Minces** : la route appelle le handler et traduit son résultat par `ToResult`. Aucune logique métier, aucun accès aux données.
- **`TypedResults` et type de retour explicite** (`Results<Ok<InvoiceResponse>, ProblemHttpResult>`) : OpenAPI en déduit le code de succès. Le 400 de la validation et les 401 et 403 de `RequirePermission` sont annoncés par `MarbleStudio.Hosting`. Le code d'un cas prévu n'est connu qu'à l'exécution : la route le déclare par `.ProducesProblem(StatusCodes.Status404NotFound)`. Ces codes arrivent dans le client généré du front.
- `WithName` (l'`operationId`, donc le nom de la fonction du client), `WithTags` (le sujet) et `WithSummary` sur chaque route.
- **Codes de retour** : GET 200/404, POST qui crée une ressource 201 avec l'en-tête `Location`, PUT/PATCH 200/404, DELETE 204/404, conflit 409, règle métier 422.
- **`CancellationToken`** dans chaque route asynchrone, transmis à tous les appels asynchrones.

## Handlers

- Une classe statique, une méthode `Handle` (`HandleAsync` si elle est asynchrone) qui reçoit la requête et ses dépendances en paramètres : `DbContext`, `ICurrentUser`, `TimeProvider`, clients d'API. Jamais `HttpContext`.
- **Un cas prévu n'est pas une exception** (introuvable, interdit, conflit, règle métier) : le handler renvoie un `ServiceResult<T>` de `MarbleStudio.Hosting`, par exemple `return ServiceError.NotFound("Facture introuvable");`. `ToResult` le traduit en Problem Details.
- Le handler reçoit et renvoie des **objets immuables**.

## Immuabilité

- **On ne modifie jamais un objet reçu en paramètre.** On crée une copie modifiée et on la renvoie : `var updated = invoice with { Status = InvoiceStatus.Paid };`.
- DTO, résultats, modèles métier : **`sealed record`**, propriétés `required` + `init`, ou record positionnel.
- Collections exposées : `IReadOnlyList<T>`, `IReadOnlyDictionary<TKey, TValue>`.
- **Seule exception : les entités EF**, générées dans `Data`, que le suivi des modifications d'EF impose de modifier. Elles ne sortent jamais du handler : il renvoie des `record`.

## Données : database-first + DbUp

- **Le schéma est défini en SQL**, pas par EF. Toute modification de la base est un nouveau fichier dans `backend/db/migrations/` : **`NNNN.<issue>.<slug>.sql`**, par exemple `0042.123.add-invoice-status.sql`.
  - `NNNN` : numéro d'ordre sur 4 chiffres, le suivant du plus grand existant. La CI refuse deux fichiers avec le même numéro.
  - **Un fichier appliqué ne se modifie jamais** : on en ajoute un nouveau.
  - **Compatible avec la version précédente de l'app** : la migration s'exécute pendant que l'ancienne version sert encore. On ajoute une colonne avant de retirer l'ancienne, à la release suivante ; une colonne renommée en une seule release, c'est une panne pendant le déploiement.
- **Le code EF est généré** depuis la base (`dotnet ef dbcontext scaffold`) dans `MyApp.Data/Generated/`, **jamais modifié à la main** : les ajouts passent par des classes `partial` à côté. Le projet `Data` référence `Npgsql.EntityFrameworkCore.PostgreSQL` et `Microsoft.EntityFrameworkCore.Design` ; `dotnet-ef` est un outil local du dépôt (`backend/.config/dotnet-tools.json`).
- **Les migrations sont appliquées par le migrateur commun**, `MarbleStudio.Migrator` de `libs`, publié en image sur GHCR (`ghcr.io/etienneamiche/marblestudio-migrator`) : l'app n'a pas d'exécutable de migration à elle. Sa version est figée dans `backend/compose.yaml` et `backend/Dockerfile.migrations`, la même dans les deux. Elle se monte à la main : Renovate ne met pas encore à jour les images.
- **Le migrateur applique chaque script dans sa propre transaction** : un script qui échoue n'est pas appliqué à moitié. Conséquence : pas de `CREATE INDEX CONCURRENTLY` dans une migration. Son journal est la table `public.schema_versions`, que le code EF généré ignore.
- **Postgres local** : `backend/compose.yaml` déclare le service `db` (Postgres, publié sur `127.0.0.1` seulement, sans mot de passe) et le service `migrator` (l'image du migrateur, `db/migrations` monté sur `/migrations`), sous un `name:` propre à l'app. La base locale n'a pas de secret.
- **`scripts/db.ps1`** tient la base locale : `up` (démarre Postgres), `migrate` (applique les migrations, la base est créée si elle manque), `scaffold` (régénère `Generated/`), `update` (`migrate` puis `scaffold`), `reset` (supprime la base puis la migre). `-Database` vise une autre base, celle des tests par exemple. `scripts/launch.ps1` lance `db.ps1 migrate` avant l'app. Avec un front, il lance le back en tâche de fond, après la migration, puis le front ; seul le back reçoit les secrets de dev.
- **Le subagent `db-ops`** (Haiku) applique les migrations sur la base locale puis relance le scaffolding (`db.ps1 update`). Le déléguer à chaque fichier SQL ajouté.
- **En production**, les migrations tournent dans le cluster : l'image du migrateur, avec les scripts de l'app, est lancée par un Job ArgoCD avant le déploiement (PreSync). La CI n'a jamais accès à la base.
- **Lectures** : `AsNoTracking`, projection directe vers un `record` avec `Select`, pagination bornée, `CancellationToken`. Le skill `optimizing-ef-core-queries` sert de grille de revue.
- **Écritures** : dans le handler, par le suivi d'EF ou `ExecuteUpdateAsync` / `ExecuteDeleteAsync`.
- Noms côté base en `snake_case` ; le scaffolding produit du PascalCase côté C#.

## Clients : un client par API appelée

- **Un dossier `Shared/Clients/<Service>/` par API**, qu'elle soit à toi (`feedback`…) ou tierce (GitHub, météo…). Le front n'appelle jamais une API tierce directement.
- **Refit** pour l'interface typée. Pour **tes propres API**, l'interface est **générée depuis leur OpenAPI** (Refitter) ; les clients partagés entre apps sont publiés dans `libs` (`MarbleStudio.<Service>.Client`).
- **Résilience** : le gestionnaire standard de .NET (`AddStandardResilienceHandler`, Polly v8 en interne) : nouvelles tentatives, délai maximal, coupe-circuit.
- **Cache applicatif** : `HybridCache`, avec une durée explicite par type de donnée. (Polly v8 ne fait plus de cache.)
- **Les réponses externes sont converties en `record` internes dès la frontière** : le reste du code ne voit jamais le format du fournisseur.
- URL et délais dans des options typées ; clés et jetons en variables d'environnement (secrets).

## Requêtes et réponses (DTO)

- Dans le dossier de la fonctionnalité, `<Action>Request.cs`. Seuls les types partagés avec le front hors de l'API (contrats des hubs) vont dans `MyApp.Contracts`.
- `sealed record`, propriétés `required` + `init` pour les requêtes, records positionnels pour les réponses.
- Nommage : `<Action>Request`, `<Action>Response` (`CreateInvoiceRequest`, `ListInvoicesResponse`). Une réponse commune à plusieurs actions d'un sujet (`InvoiceResponse`) monte dans `Shared/`.
- Commentaires XML `<summary>` sur chaque DTO exposé : ils alimentent OpenAPI.
- Dates : **`DateTimeOffset`**, jamais `DateTime`. Énumérations sérialisées en chaînes.
- Une entité EF n'est jamais exposée par l'API.

## Validation

- **FluentValidation** : un validateur par requête, `<Action>Validator.cs`, à côté d'elle. Il est enregistré et appliqué automatiquement par `MarbleStudio.Hosting` sur le groupe `/api`, et ses erreurs sortent en Problem Details (400, détail par champ). On ne l'appelle pas à la main.
- La validation d'entrée vérifie la forme. Une règle métier (doublon, état incompatible) se vérifie dans le handler.

## Authentification, utilisateur courant, droits

Pour une app créée avec l'option `auth` de `template-dotnet` ; sans elle, l'API est ouverte.

- **Toute route exige un utilisateur connecté par défaut** (politique de repli). L'accès anonyme se déclare explicitement par `.AllowAnonymous()`.
- Mode `oidc`, **pas encore essayé avec Authelia** : validation de son jeton d'accès (`JwtBearer`). Il est opaque par défaut : le client enregistré dans la configuration d'Authelia (`homelab`) doit demander des JWT.
- Mode `forward-auth` : identité lue dans les en-têtes posés par Authelia. **Ils ne sont fiables qu'à deux conditions, toutes deux nécessaires** :
  1. une NetworkPolicy ne laisse que Traefik joindre l'app ;
  2. **chaque** route de Traefik vers l'app applique le middleware *forward-auth*, dont `authResponseHeaders` liste les quatre en-têtes lus par `MarbleStudio.Hosting` **0.5.0 ou plus** (`Remote-User`, `Remote-Name`, `Remote-Email`, `Remote-Groups`) : leurs valeurs remplacent alors celles du client. Une version plus ancienne lit d'autres en-têtes, que Traefik laisserait passer : elle ne s'utilise pas dans ce mode. Une route sans ce middleware (un *webhook* public, par exemple) laisserait un client se déclarer n'importe qui.
- En local, `MarbleStudio.Hosting` connecte un utilisateur fictif (`appsettings.Local.json`, mode `Local`, refusé dans tout autre environnement).
- **`ICurrentUser`** (fourni par `MarbleStudio.Hosting`) est le seul accès à l'identité : identifiant, email, nom, rôles, permissions. Personne ne lit `HttpContext` ailleurs.
- **Rôles** : groupes Authelia `<app>-<rôle>` (`factures-admin`…), reçus dans le jeton ou dans les en-têtes. **Permissions** : définies par l'app (`Invoices.Read`, `Invoices.Write`…), déclarées avec les rôles qui les donnent dans `Shared/Permissions.cs`, vérifiées sur la route : `.RequirePermission(Permissions.Invoices.Write)`. **Le code ne teste jamais un rôle**, toujours une permission.
- **Impersonation** : un utilisateur avec la permission `Users.Impersonate` envoie l'en-tête `X-Impersonate-User: <id>`. `ICurrentUser` expose alors l'utilisateur **effectif** et l'utilisateur **réel** ; chaque action est journalisée avec les deux. Une impersonation ne donne jamais la permission d'impersonner.

## Configuration

- **Options typées validées au démarrage** (`ValidateOnStart`) : une config invalide arrête l'app immédiatement.
- `appsettings.json` : valeurs par défaut. `appsettings.Local.json` : poste local (`ASPNETCORE_ENVIRONMENT=Local`), **sans secret**.
- **Pas d'`appsettings.Production.json`** : la config de prod vit dans `homelab` et arrive en variables d'environnement (`Section__Cle`). La même image tourne partout.
- **Aucun secret dans un fichier `appsettings*`** : variables d'environnement uniquement (`sops exec-env` en local, Secret Kubernetes en prod).

## Transverse : `MarbleStudio.Hosting`

Deux lignes dans `Program.cs` (`builder.AddMarbleStudioDefaults()`, puis `app.UseMarbleStudioDefaults()`) et `WithFluentValidation()` sur le groupe `/api` branchent : logs JSON, OpenTelemetry (export désactivé par défaut), Problem Details et gestionnaire d'exceptions, validation FluentValidation, `/healthz` et `/ready`, OpenAPI (+ Scalar en local), identifiant de corrélation, authentification et `ICurrentUser`. **On ne recâble pas ces briques à la main dans une app.**

## Temps réel (SignalR)

- Hubs **fortement typés** (`Hub<IInvoiceClient>`) dans `MyApp.Api/Hubs/`, exposés sur `/hubs/<nom>`, avec la même authentification que l'API.
- Les interfaces de contrat vivent dans `MyApp.Contracts` : **les types TypeScript du front en sont générés**, jamais écrits à la main.

## Style

- Espaces de noms déclarés sur une ligne, **constructeurs primaires**, classes **`sealed`** par défaut (les analyseurs ne le vérifient que pour les types `internal` : pour les types publics, c'est à la revue), un type par fichier (sauf `<Action>Request.cs`, qui réunit la requête, la réponse et les types propres à l'action), dossiers = espaces de noms.
- Méthodes asynchrones suffixées `Async`, `CancellationToken` en dernier paramètre.
- `dotnet format` et le build (avertissements = erreurs) tournent à chaque fin de tour d'agent, dans `backend/` d'une app et `dotnet/` de `libs`.

## Tests

- **xUnit v3**, **Shouldly** pour les assertions, **NSubstitute** pour les doublures.
- **Unitaires** : la logique pure d'un handler, quand elle le justifie, avec les clients d'API simulés.
- **Intégration** : chaque route, via `WebApplicationFactory` (succès, entrée invalide, cas prévus, droits), dans `Features/<Sujet>/<Action>Tests.cs`, contre le **Postgres local** (Docker), sur une base de test **recréée et migrée par le migrateur commun avant chaque série de tests** (`scripts/db.ps1 reset -Database <base>_test`). Pas de Testcontainers.
- **Architecture** : le test NetArchTest des dépendances entre fonctionnalités et projets.
- Nommage : `Methode_QuandCondition_DoitResultat` (en anglais : `GetById_WhenMissing_ReturnsNotFound`).
