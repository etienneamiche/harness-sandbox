#Requires -Version 7.4

<#
.SYNOPSIS
  Lance l'application en local.

.DESCRIPTION
  Fichier commun géré par le harness : il lit ce que chaque module déclare dans
  .harness/modules/<module>/module.json (bloc `launch`), et lance la brique trouvée dans le projet.
  `roots` liste les dossiers possibles (frontend/ d'une app, node/ de libs, backend/ d'une app) :
  le premier présent est retenu, et {root} est remplacé par son nom. Si le dossier `installed`
  manque, la commande `install` passe d'abord.

  Plusieurs briques (frontend/ et backend/ d'une app) se lancent ensemble, dans la même console :
  chaque commande `install` d'abord, puis les briques sans `foreground` en tâche de fond (le back),
  enfin celle qui a `foreground` au premier plan (le front). Quand celle-ci s'arrête (Ctrl+C), les
  briques en tâche de fond sont arrêtées avec leurs processus enfants.

  Secrets de dev : seules les briques qui déclarent `secrets` (le back) les reçoivent. Si le
  fichier SOPS de l'app existe, leur commande de lancement passe par `sops exec-env`. Les valeurs
  n'arrivent que dans l'environnement du processus lancé : ni fichier en clair, ni affichage. Par
  défaut, le fichier est homelab/secrets/dev/<project_name>.sops.yaml, homelab étant le dossier
  voisin du projet et project_name celui de .copier-answers.harness.yml.
  Sans ce fichier, l'app se lance sans secret. L'installation ne reçoit jamais les secrets.

  Base locale : si backend/compose.yaml existe, `scripts/db.ps1 migrate` démarre Postgres et
  applique les migrations avant le lancement. Ni la base ni le migrateur ne reçoivent les secrets.

.PARAMETER SecretsFile
  Fichier SOPS des secrets de dev, à la place du fichier par défaut. Il doit exister.

.PARAMETER DryRun
  Affiche les commandes sans les lancer (rien n'est déchiffré).

.EXAMPLE
  pwsh -NoProfile -File scripts/launch.ps1
#>
param(
    [string] $SecretsFile,
    [switch] $DryRun
)

$ErrorActionPreference = 'Stop'

function Stop-Launch([string] $Message) {
    Write-Host $Message -ForegroundColor Red
    exit 1
}
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$bricks = foreach ($manifest in Get-ChildItem (Join-Path $project '.harness' 'modules' '*' 'module.json') -ErrorAction SilentlyContinue) {
    $launch = (Get-Content $manifest.FullName -Raw | ConvertFrom-Json -AsHashtable)['launch']
    if (-not $launch) { continue }
    if (-not $launch.command) { Stop-Launch "Le bloc launch de $($manifest.FullName) n'a pas de commande." }
    # Un dossier qui n'a que les instructions d'agents posées par le harness n'a pas encore sa brique.
    $root = @($launch.roots) | Where-Object { Test-Path -LiteralPath (Join-Path $project $_) -PathType Container } | Where-Object {
        $names = @(Get-ChildItem -LiteralPath (Join-Path $project $_) -Force -Name)
        -not $names -or ($names | Where-Object { $_ -notin 'AGENTS.md', 'CLAUDE.md' })
    } | Select-Object -First 1
    if ($root) {
        [pscustomobject]@{
            Name       = $launch.name
            Installed  = if ($launch.installed) { $launch.installed.Replace('{root}', $root) }
            Install    = if ($launch.install) { $launch.install.Replace('{root}', $root) }
            Command    = $launch.command.Replace('{root}', $root)
            Secrets    = $launch.secrets -eq $true
            Foreground = $launch.foreground -eq $true
        }
    }
}
$bricks = @($bricks)

if ($bricks.Count -eq 0) {
    Stop-Launch "Rien à lancer : aucun module de .harness/modules ne déclare de lancement pour un dossier de ce projet."
}
$foreground = @($bricks | Where-Object Foreground)
if ($foreground.Count -gt 1) {
    Stop-Launch "Plusieurs briques veulent le premier plan ($($foreground.Name -join ', ')) : une seule le peut."
}
# Le premier plan en dernier ; sans brique qui le demande, la dernière trouvée le prend.
$bricks = @($bricks | Where-Object { -not $_.Foreground }) + $foreground

# Secrets de dev, pour les seules briques qui les déclarent : le fichier désigné, sinon celui de
# l'app dans le homelab voisin, s'il existe.
$secretBricks = @($bricks | Where-Object Secrets)
if ($SecretsFile) {
    if (-not (Test-Path -LiteralPath $SecretsFile -PathType Leaf)) { Stop-Launch "Fichier de secrets introuvable : $SecretsFile" }
    $secrets = (Resolve-Path -LiteralPath $SecretsFile).Path
}
else {
    $secrets = $null
    $answers = Join-Path $project '.copier-answers.harness.yml'
    # Un nom absent ou inattendu (séparateur de chemin, `..`) laisse simplement l'app sans secret.
    $name = $null
    $line = if (Test-Path -LiteralPath $answers) { Select-String -LiteralPath $answers -Pattern '^project_name:\s*(.+?)\s*$' | Select-Object -First 1 }
    if ($line) {
        $value = $line.Matches[0].Groups[1].Value.Trim('''', '"')
        if ($value -match '^[\w. -]+$' -and $value -notmatch '\.\.') { $name = $value }
    }
    if ($name) {
        $candidate = Join-Path (Split-Path $project -Parent) 'homelab' 'secrets' 'dev' "$name.sops.yaml"
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { $secrets = $candidate }
    }
}
if ($secrets -and $secretBricks.Count -eq 0) {
    if ($SecretsFile) { Write-Host "secrets de dev : $secrets ne sert à aucune brique (aucune ne déclare secrets)" -ForegroundColor Yellow }
    $secrets = $null
}
if ($secrets) {
    if (-not (Get-Command sops -ErrorAction SilentlyContinue)) {
        Stop-Launch "Secrets de dev présents ($secrets), mais sops est introuvable : il s'installe avec le profil admin de setup-workstation.ps1."
    }
    Write-Host "secrets de dev : $secrets (sops exec-env, pour $($secretBricks.Name -join ', '))" -ForegroundColor Cyan
}

# Le programme et ses arguments qui lancent une brique. sops exec-env passe la commande au shell
# du système (cmd /C, sh -c) : encodée, elle traverse ce shell sans souci de guillemets.
function Get-Invocation($Brick) {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($Brick.Command))
    if ($secrets -and $Brick.Secrets) { 'sops', @('exec-env', $secrets, "pwsh -NoProfile -EncodedCommand $encoded") }
    else { 'pwsh', @('-NoProfile', '-EncodedCommand', $encoded) }
}

# Arrête un processus lancé en tâche de fond, avec ses enfants (dotnet watch lance l'API).
function Stop-Tree([System.Diagnostics.Process] $Process) {
    if ($Process.HasExited) { return }
    if ($IsWindows) { taskkill /PID $Process.Id /T /F *> $null }
    else { $Process.Kill($true) }
}

# Base locale : si l'app en a une (backend/compose.yaml), Postgres démarre et les migrations
# passent avant le lancement, par scripts/db.ps1.
if (Test-Path -LiteralPath (Join-Path $project 'backend' 'compose.yaml') -PathType Leaf) {
    $db = Join-Path $project 'scripts' 'db.ps1'
    if (-not (Test-Path -LiteralPath $db -PathType Leaf)) {
        Stop-Launch "backend/compose.yaml existe, mais scripts/db.ps1 manque : il est posé par le harness avec le module dotnet."
    }
    Write-Host 'base : scripts/db.ps1 migrate' -ForegroundColor Cyan
    if (-not $DryRun) {
        pwsh -NoProfile -File $db migrate
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

$background = [System.Collections.Generic.List[object]]::new()
# Vrai tant que le premier plan n'a pas rendu la main de lui-même (Ctrl+C l'interrompt).
$interrupted = $false
Push-Location $project
try {
    # Toutes les installations d'abord : une brique qui ne s'installe pas ne laisse rien tourner.
    foreach ($brick in $bricks) {
        if ($brick.Install -and -not (Test-Path -LiteralPath (Join-Path $project $brick.Installed))) {
            Write-Host "$($brick.Name) : $($brick.Install)" -ForegroundColor Cyan
            if (-not $DryRun) {
                pwsh -NoProfile -Command $brick.Install
                if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            }
        }
    }
    $last = $bricks[-1]
    foreach ($brick in $bricks) {
        $file, $arguments = Get-Invocation $brick
        if ($brick -ne $last) {
            Write-Host "$($brick.Name) : $($brick.Command) (en tâche de fond)" -ForegroundColor Cyan
            if (-not $DryRun) {
                # Start-Process reçoit une seule ligne de commande : chaque argument entre guillemets.
                $commandLine = ($arguments | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
                $background.Add([pscustomobject]@{ Name = $brick.Name; Process = (Start-Process $file -ArgumentList $commandLine -NoNewWindow -PassThru) })
            }
            continue
        }
        Write-Host "$($brick.Name) : $($brick.Command)" -ForegroundColor Cyan
        if (-not $DryRun) {
            $interrupted = $true
            & $file @arguments
            $code = $LASTEXITCODE
            # Ctrl+C : 0xC000013A sous Windows, 130 ailleurs.
            $interrupted = $code -in -1073741510, 130
            exit $code
        }
    }
}
finally {
    foreach ($started in $background) {
        # Une brique de fond déjà finie (sops sans clé, projet introuvable) ne doit pas passer
        # inaperçue derrière la sortie du premier plan. Un Ctrl+C atteint toute la console : une
        # brique arrêtée dans les dernières secondes l'a été par lui, normalement.
        if ($started.Process.HasExited) {
            if (-not $interrupted -or $started.Process.ExitTime -lt (Get-Date).AddSeconds(-5)) {
                Write-Host "$($started.Name) était déjà arrêté (code $($started.Process.ExitCode)) : voir sa sortie plus haut." -ForegroundColor Yellow
            }
        }
        else { Stop-Tree $started.Process }
    }
    Pop-Location
}
