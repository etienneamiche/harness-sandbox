# memory-guard : une règle ou une décision ne vit pas dans la mémoire automatique de Claude Code
# (<dossier de config>/projects/<projet>/memory/), qu'aucun autre outil ne lit. Lire et supprimer restent permis.
# shortcut: dans un shell, seules les écritures reconnaissables sont vues (redirection, tee, sed -i, cp, mv et les
# cmdlets équivalentes, vers un chemin écrit en clair) ; une variable, un lien, un script ou bash -c passe. Un faux
# positif coûterait plus cher qu'un oubli : à étendre si une forme non vue revient souvent.
@{
    Name     = 'memory-guard'
    Event    = 'PreToolUse'
    Tools    = 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell'
    Profiles = 'minimal', 'standard', 'strict'
    Kind     = 'guard'
    Run      = {
        param($ctx)
        function Resolve-Target([string] $path, [string] $base) {
            $path = $path -replace '\\', '/' -replace '^//[?.]/' -replace '^(~|\$\{?HOME\}?|\$env:(HOME|USERPROFILE))(?=/|$)', $HOME.Replace('$', '$$')
            if ($env:CLAUDE_CONFIG_DIR) { $path = $path -replace '^\$(\{CLAUDE_CONFIG_DIR\}|(env:)?CLAUDE_CONFIG_DIR)(?=/|$)', $env:CLAUDE_CONFIG_DIR.Replace('$', '$$') }
            # Git Bash écrit C:\x sous la forme /c/x.
            if ($IsWindows) { $path = $path -replace '^/([a-z])(?=/|$)', '$1:' }
            [IO.Path]::GetFullPath($path, $base)
        }
        $config = Resolve-Target ($env:CLAUDE_CONFIG_DIR ? $env:CLAUDE_CONFIG_DIR : (Join-Path $HOME '.claude')) $ctx.Cwd
        function Test-Memory([string] $full, [string] $inside) {
            $rel = [IO.Path]::GetRelativePath($config, $full) -replace '\\', '/'
            [regex]::IsMatch($rel, "^projects/[^/]+/memory$inside`$", $IsWindows ? 'IgnoreCase' : 'None')
        }
        $forbidden = '/(?!(poste-local|MEMORY)\.md$).+'
        $deny = @{ Decision = 'deny'; Reason = "la mémoire de Claude Code n'est lue par aucun autre outil : une règle, une décision ou un travail à faire va dans le dépôt. AGENTS.md si c'est propre au projet, les conventions du harness (issue harness-update) si ça vaut partout, un ADR pour une décision structurante, une issue ou la roadmap pour un travail à faire. Seul ce qui ne vaut que sur ce poste (piège, chemin local) va dans poste-local.md, de ce même dossier ; MEMORY.md en reste l'index." }

        if ($ctx.ToolName -notin 'Bash', 'PowerShell') {
            $path = Get-Value $ctx.ToolInput 'file_path' (Get-Value $ctx.ToolInput 'notebook_path' '')
            if ($path -and (Test-Memory (Resolve-Target $path $ctx.Cwd) $forbidden)) { return $deny }
            return
        }

        $bash = $ctx.ToolName -eq 'Bash'
        $escape = $bash ? '\\' : '`'
        # Le texte d'un heredoc ou d'une here-string n'est pas une commande.
        $cmd = Get-Value $ctx.ToolInput 'command' ''
        $cmd = $bash ? ($cmd -replace '(?s)((?<!<)<<-?[ \t]*([''"]?)(\w+)\2[^\n]*)\n(.*?\n)??[ \t]*\3[ \t]*(?=\r?\n|$)', '$1') : ($cmd -replace '(?s)@([''"])[ \t]*\r?\n.*?\n\1@', "''")
        $cmd = $cmd -replace "$escape\r?\n", ' '
        $quoted = "'([^']*)'|`"((?:[^`"$escape]|$escape[\s\S])*)`""
        $token = "(?<=^|\s)#[^\n]*|(?<out>[\d*]?>>?\|?)|(?<in><+)|(?<word>(?:$quoted|$escape[\s\S]|[^\s;|&<>()'`"])+)|(?<end>[;|&()\n])"
        # Une commande que cette lecture ne sait pas suivre passe : pas de refus sur une erreur de la garde.
        try {
            $cwd = $ctx.Cwd; $next = ''; $words = [Collections.Generic.List[string]]::new()
            foreach ($m in [regex]::Matches("$cmd`n", $token)) {
                if ($m.Groups['out'].Success) { $next = 'out'; continue }
                if ($m.Groups['in'].Success) { $next = 'in'; continue }
                $targets = @()
                $word = $m.Groups['word'].Value -replace $quoted, '$1$2' -replace "$escape(?=\s)"
                if ($m.Groups['word'].Success -and $m.Value -notin '{', '}') {
                    if ($next -eq 'out') { $targets = @($word) }
                    elseif (-not $next -and ($words.Count -or $word -notmatch '^(do|then|else|sudo|\w+=.*)$')) { $words.Add($word) }
                    $next = ''
                }
                elseif ($m.Groups['end'].Success -or $m.Value -in '{', '}') {
                    # Fin d'une commande : ses arguments, puis ce qu'elle écrit.
                    $next = ''
                    $name = $words.Count ? ($words[0] -replace '^.*[\\/]' -replace '\.exe$') : ''
                    $gnuCopyMove = $name -in 'cp', 'mv' -and ($bash -or -not $IsWindows -or $words[0] -match '(\.exe$|[\\/])')
                    $named = @{}; $free = [Collections.Generic.List[string]]::new(); $endOfOptions = $false
                    for ($i = 1; $i -lt $words.Count; $i++) {
                        if ($endOfOptions) { $free.Add($words[$i]); continue }
                        if ($words[$i] -eq '--') { $endOfOptions = $true; continue }
                        if (($bash -or $gnuCopyMove) -and $words[$i] -match '^-') {
                            if ($gnuCopyMove) {
                                if ($words[$i] -cmatch '(?s)^--(?<opt>[a-z-]+)(?:=(?<val>.*))?$') {
                                    $opt = $Matches['opt']; $hasEq = $Matches.ContainsKey('val')
                                    if ('target-directory'.StartsWith($opt, [StringComparison]::Ordinal)) {
                                        if ($hasEq) { $named['destination'] = $Matches['val'] }
                                        elseif ($i + 1 -lt $words.Count) { $named['destination'] = $words[++$i] }
                                    }
                                    elseif ($opt.Length -ge 2 -and 'suffix'.StartsWith($opt, [StringComparison]::Ordinal)) {
                                        if (-not $hasEq -and $i + 1 -lt $words.Count) { $i++ }
                                    }
                                }
                                elseif ($words[$i] -cmatch '^-[a-su-zA-RT-Z]*S$') { if ($i + 1 -lt $words.Count) { $i++ } }
                                elseif ($words[$i] -cmatch '(?s)^-[a-su-zA-RT-Z]*t(.+)') { $named['destination'] = $Matches[1] }
                                elseif ($words[$i] -cmatch '^-[a-su-zA-RT-Z]*t$' -and $i + 1 -lt $words.Count) { $named['destination'] = $words[++$i] }
                            }
                        }
                        elseif (-not $bash -and $words[$i] -match '(?s)^-(?<p>[a-zA-Z]\w*)(?::(?<v>.*))?$') {
                            $paramName = $Matches['p']
                            $hasInline = $Matches.ContainsKey('v')
                            $inlineVal = $hasInline ? $Matches['v'] : $null
                            $escaped = [Management.Automation.WildcardPattern]::Escape($paramName)
                            $isCopyMove = $name -match '^(cp|mv|copy|move|cpi|mi|Copy-Item|Move-Item)$'
                            $isTee = $name -match '^(tee|Tee-Object)$'
                            $isOutFile = $name -eq 'Out-File'
                            $isContentOrTee = $name -match '^(sc|ac|Set-Content|Add-Content|tee|Tee-Object)$'
                            $isSwitch = $paramName -in 'db', 'cf', 'wi', 'vb' -or
                                ('Recurse', 'Append', 'NoNewline', 'NoClobber', 'NoOverwrite', 'AsByteStream' -like "$escaped*") -or
                                (-not $isCopyMove -and 'Debug' -like "$escaped*") -or
                                (-not $isContentOrTee -and 'Verbose' -like "$escaped*") -or
                                ($isOutFile -and 'Confirm' -like "$escaped*") -or
                                ($paramName.Length -ge 2 -and ('Force', 'WhatIf', 'Confirm', 'Verbose', 'Container' -like "$escaped*")) -or
                                ($paramName.Length -ge 3 -and ('Debug', 'PassThru' -like "$escaped*"))
                            if (-not $isSwitch) {
                                $key = if ($isCopyMove -and 'Destination' -like "$escaped*") { 'destination' }
                                elseif ($paramName -eq 'lp' -or ('LiteralPath' -like "$escaped*") -or ($isTee -and 'FilePath' -like "$escaped*") -or ($paramName.Length -ge 2 -and (('Path', 'PSPath' -like "$escaped*") -or ($isOutFile -and 'FilePath' -like "$escaped*")))) { 'path' }
                                else { 'other' }
                                if ($hasInline) { $named[$key] = $inlineVal }
                                elseif ($i + 1 -lt $words.Count) { $named[$key] = $words[++$i] }
                            }
                        }
                        else { $free.Add($words[$i]) }
                    }
                    $sources = @($named['path']) + $free | Where-Object { $_ }
                    switch -Regex ($name) {
                        '^(cd|sl|Set-Location)$' { $cwd = $sources ? (Resolve-Target @($sources)[0] $cwd) : $ctx.Cwd }
                        '^(tee|Tee-Object)$' { $targets = @($sources) }
                        '^(sc|ac|Set-Content|Add-Content|Out-File)$' { $targets = @($sources | Select-Object -First 1) }
                        '^sed$' { if ($words -cmatch '^(-[nErsuz]*i|--in-place)') { $targets = @($sources) } }
                        '^(cp|mv|copy|move|cpi|mi|Copy-Item|Move-Item)$' {
                            $to = $named['destination']
                            if (-not $to -and @($sources).Count -ge 2) { $to = @($sources)[-1]; $sources = @($sources)[0..(@($sources).Count - 2)] }
                            # Vers le dossier lui-même : le fichier y garde son nom.
                            if ($to) { $targets = @((Test-Memory (Resolve-Target $to $cwd) '/?') ? @($sources | ForEach-Object { "$to/$(Split-Path $_ -Leaf)" }) : $to) }
                        }
                    }
                    $words.Clear()
                    # Un cd entre parenthèses ne vaut que dans son sous-shell.
                    if ($m.Value -eq ')') { $cwd = $ctx.Cwd }
                }
                foreach ($target in $targets) { if ($target -and (Test-Memory (Resolve-Target $target $cwd) $forbidden)) { return $deny } }
            }
        }
        catch { Write-Debug $_ }
    }
}
