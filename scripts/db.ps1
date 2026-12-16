#Requires -Version 7.4

<#
.SYNOPSIS
  Gère le Postgres local de l'app : démarrage, migrations, code EF généré.

.DESCRIPTION
  Fichier commun géré par le harness. Il s'appuie sur backend/compose.yaml (option postgres de
  template-dotnet), qui déclare deux services :
  - `db` : Postgres, publié sur 127.0.0.1 seulement, sans mot de passe (trust), sa base par défaut
    dans POSTGRES_DB ;
  - `migrator` : l'image du migrateur commun (MarbleStudio.Migrator, dans libs), avec
    backend/db/migrations monté sur /migrations.
  La base locale n'a pas de secret : la chaîne de connexion ne contient aucun mot de passe.

  Commandes :
    up        démarre Postgres et attend qu'il soit prêt ;
    migrate   up, puis applique les migrations (la base est créée si elle manque) ;
    scaffold  up, puis régénère le code EF dans backend/src/*.Data/Generated/ (dotnet ef, outil
              local du dépôt), en écrasant l'existant ; le journal du migrateur n'y figure pas ;
    update    migrate puis scaffold ;
    reset     supprime la base, puis migrate.

.PARAMETER Command
  up, migrate, scaffold, update ou reset.

.PARAMETER Database
  Base visée, à la place de celle du compose (POSTGRES_DB) : par exemple la base des tests.
  Minuscules, chiffres et `_`, en commençant par une lettre.

.EXAMPLE
  pwsh -NoProfile -File scripts/db.ps1 update

.EXAMPLE
  pwsh -NoProfile -File scripts/db.ps1 reset -Database monapp_test
#>
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('up', 'migrate', 'scaffold', 'update', 'reset')]
    [string] $Command,
    [string] $Database
)

$ErrorActionPreference = 'Stop'

function Stop-Db([string] $Message) {
    Write-Host $Message -ForegroundColor Red
    exit 1
}

$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$backend = Join-Path $project 'backend'
$compose = Join-Path $backend 'compose.yaml'
if (-not (Test-Path -LiteralPath $compose -PathType Leaf)) {
    Stop-Db "backend/compose.yaml introuvable : l'app n'a pas de base locale (option postgres de template-dotnet)."
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Stop-Db 'docker est introuvable : installe et démarre Docker Desktop.'
}

# Les options longues seulement (--file, --env…) : une option courte serait prise pour un paramètre
# PowerShell si docker était un script. Tous les profils sont actifs : le migrateur peut en avoir un,
# pour ne pas démarrer avec un `docker compose up` sans service nommé.
# Invoke-Compose rend la sortie (config, port, requêtes) ; Show-Compose l'affiche au fil de l'eau
# (démarrage, migrations), pour que le message d'une migration en échec reste visible.
function Invoke-Compose {
    $output = docker compose --file $compose --profile '*' @args
    if ($LASTEXITCODE -ne 0) {
        $output | Out-Host
        Stop-Db "docker compose $($args[0]) a échoué (code $LASTEXITCODE)."
    }
    $output
}

function Show-Compose {
    docker compose --file $compose --profile '*' @args | Out-Host
    if ($LASTEXITCODE -ne 0) { Stop-Db "docker compose $($args[0]) a échoué (code $LASTEXITCODE)." }
}

$config = (Invoke-Compose config --format json) -join "`n" | ConvertFrom-Json -AsHashtable
if (-not $config.services -or -not $config.services.ContainsKey('db')) {
    Stop-Db 'backend/compose.yaml ne déclare pas de service db.'
}

$name = if ($Database) { $Database } else { $config.services.db.environment.POSTGRES_DB }
if (-not $name) { Stop-Db 'Aucune base visée : ni -Database, ni POSTGRES_DB dans le service db de backend/compose.yaml.' }
if ($name -cnotmatch '\A[a-z][a-z0-9_]{0,62}\z') {
    Stop-Db "Nom de base invalide : « $name » (minuscules, chiffres et _, en commençant par une lettre)."
}
if ($name -in 'postgres', 'template0', 'template1') { Stop-Db "La base « $name » est réservée à Postgres." }

function Start-Db {
    Write-Host 'base : démarrage de Postgres' -ForegroundColor Cyan
    Show-Compose up --detach --wait db
}

function Invoke-Migrate {
    if (-not $config.services.ContainsKey('migrator')) { Stop-Db 'backend/compose.yaml ne déclare pas de service migrator.' }
    Write-Host "base : migrations de $name" -ForegroundColor Cyan
    # Le migrateur rejoint le réseau du compose : il joint Postgres par le nom du service.
    Show-Compose run --rm --no-deps `
        --env "MIGRATOR_CONNECTION_STRING=Host=db;Port=5432;Username=postgres;Database=$name" `
        --env 'MIGRATOR_ENSURE_DATABASE=true' migrator
}

# Requête SQL sur la base de maintenance (ou une autre), par psql dans le conteneur : lignes brutes.
function Invoke-Psql([string] $Sql, [string] $On = 'postgres') {
    Invoke-Compose exec --no-TTY db psql --username postgres --dbname $On --tuples-only --no-align --quiet --command $Sql
}

function Invoke-Scaffold {
    $data = @(Get-ChildItem (Join-Path $backend 'src') -Directory -Filter '*.Data' -ErrorAction SilentlyContinue)
    if ($data.Count -ne 1) { Stop-Db "Un seul projet backend/src/*.Data attendu, trouvé : $($data.Count) $($data.Name -join ', ')" }
    $context = ($data[0].Name -replace '\.Data$', '' -replace '\.', '') + 'DbContext'

    # Tables et vues de l'app, sans le journal du migrateur (public.schema_versions) : sans --table,
    # dotnet ef prendrait tout, journal compris.
    $sql = "SELECT table_schema || '.' || table_name FROM information_schema.tables " +
        "WHERE table_schema NOT IN ('pg_catalog', 'information_schema') " +
        "AND NOT (table_schema = 'public' AND table_name = 'schema_versions') ORDER BY 1"
    $tables = @(Invoke-Psql $sql $name | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
    if ($tables.Count -eq 0) {
        Write-Host "base : aucune table dans $name, rien à générer." -ForegroundColor Yellow
        return
    }

    $port = (Invoke-Compose port db 5432 | Select-Object -First 1) -replace '^.*:', ''
    if ($port -notmatch '^\d+$') { Stop-Db 'Port de Postgres introuvable : le service db publie-t-il le port 5432 ?' }
    $connection = "Host=127.0.0.1;Port=$port;Username=postgres;Database=$name"

    Write-Host "base : code EF de $name dans $($data[0].Name)/Generated ($($tables.Count) table(s) ou vue(s))" -ForegroundColor Cyan
    Push-Location $backend
    try {
        dotnet tool restore | Out-Host
        if ($LASTEXITCODE -ne 0) { Stop-Db "dotnet tool restore a échoué (code $LASTEXITCODE)." }
        # dotnet ef lit les métadonnées du projet : il doit être restauré.
        dotnet restore $data[0].FullName | Out-Host
        if ($LASTEXITCODE -ne 0) { Stop-Db "dotnet restore a échoué (code $LASTEXITCODE)." }
        $tableArgs = foreach ($t in $tables) { '--table'; $t }
        dotnet ef dbcontext scaffold $connection Npgsql.EntityFrameworkCore.PostgreSQL `
            --project $data[0].FullName --output-dir Generated --context $context `
            --force --no-onconfiguring @tableArgs | Out-Host
        if ($LASTEXITCODE -ne 0) { Stop-Db "dotnet ef dbcontext scaffold a échoué (code $LASTEXITCODE)." }
    }
    finally {
        Pop-Location
    }
}

Start-Db
switch ($Command) {
    'up' { }
    'migrate' { Invoke-Migrate }
    'scaffold' { Invoke-Scaffold }
    'update' { Invoke-Migrate; Invoke-Scaffold }
    'reset' {
        Write-Host "base : suppression de $name" -ForegroundColor Cyan
        # Entre guillemets : un nom valide peut être un mot réservé (user, order). Le motif exclut le guillemet.
        Invoke-Psql "DROP DATABASE IF EXISTS `"$name`" WITH (FORCE)" | Out-Host
        Invoke-Migrate
    }
}
