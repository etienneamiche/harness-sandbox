# auditor-write : auditor n'écrit que le fichier de son commentaire de revue, un .md ou un .json du dossier
# temporaire du système, hors de tout dépôt. Son texte peut ainsi citer n'importe quelle commande (git-guard
# lit les commandes, pas les fichiers), sans qu'auditor puisse modifier le code qu'il relit.
@{
    Name     = 'auditor-write'
    Event    = 'PreToolUse'
    Tools    = 'Edit|Write|MultiEdit|NotebookEdit'
    Profiles = 'minimal', 'standard', 'strict'
    Kind     = 'guard'
    Run      = {
        param($ctx)
        if ($ctx.AgentType -ne 'auditor') { return }
        $deny = @{ Decision = 'deny'; Reason = "auditor n'écrit que son commentaire de revue, avec l'outil Write, dans un fichier .md ou .json du dossier temporaire du système, hors de tout dépôt et sans lien sur le chemin." }
        if ($ctx.ToolName -ne 'Write') { return $deny }

        $raw = Get-Value $ctx.ToolInput 'file_path' ''
        # Sur POSIX, un lien symbolique est résolu avant `..` : rejeter tout segment `..` avant GetFullPath.
        if (-not $raw -or $raw -match '(^|[\\/])\.\.([\\/]|$)' -or (-not [IO.Path]::IsPathFullyQualified($raw) -and $ctx.Cwd -match '(^|[\\/])\.\.([\\/]|$)')) { return $deny }
        $temp = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetFullPath([IO.Path]::GetTempPath()))
        $full = [IO.Path]::GetFullPath($raw, $ctx.Cwd)
        $rel = [IO.Path]::GetRelativePath($temp, $full)
        # Un `:` désigne un flux NTFS ; claude-harness garde l'état des hooks (accords, commandes déjà refusées).
        if ([IO.Path]::IsPathRooted($rel) -or $rel -match '^\.\.?([\\/]|$)|:|^claude-harness[. ]*([\\/]|$)' -or $rel -notmatch '\.(md|json)\z') { return $deny }
        $project = [IO.Path]::GetRelativePath($ctx.ProjectDir, $full)
        if (-not [IO.Path]::IsPathRooted($project) -and $project -notmatch '^\.\.([\\/]|$)') { return $deny }

        # Du fichier au dossier temporaire : ni lien, ni jonction, ni dépôt.
        for ($at = $full; $at.Length -gt $temp.Length; $at = Split-Path $at) {
            $attributes = [IO.FileInfo]::new($at).Attributes
            if ([int] $attributes -ne -1 -and $attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) { return $deny }
            if (Test-Path -LiteralPath (Join-Path $at '.git')) { return $deny }
        }
    }
}
