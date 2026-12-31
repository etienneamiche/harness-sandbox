using namespace System.Management.Automation.Language
# destructive-guard : une commande destructive est refusée au premier essai.
# L'agent doit d'abord exposer ce qui sera touché et comment revenir en arrière ;
# la même commande, relancée dans la même session, passe.
# Exception, permise d'emblée : une commande qui ne fait que supprimer des chemins littéraux du dossier temporaire
# de la session (scratchpad_dir, dans l'entrée du hook ; absent avant Claude Code 2.1.257 : pas d'exception).
@{
    Name     = 'destructive-guard'
    Event    = 'PreToolUse'
    Tools    = 'Bash|PowerShell'
    Profiles = 'standard', 'strict'
    Kind     = 'guard'
    Run      = {
        param($ctx)
        $cmd = Get-Value $ctx.ToolInput 'command' ''
        $patterns = @(Get-Value $ctx.Config 'destructivePatterns' @())
        if (-not (Test-AnyMatch $cmd $patterns)) { return }

        # Les chemins que supprime une commande faite seulement de Remove-Item et de variables affectées à une chaîne
        # littérale. Rien au moindre autre élément : la commande n'est alors pas permise d'emblée.
        function Get-PowerShellTarget([string] $text) {
            $errors = $null
            $ast = [Parser]::ParseInput($text, [ref] $null, [ref] $errors)
            if ($errors -or $ast.ParamBlock -or $ast.DynamicParamBlock -or $ast.BeginBlock -or $ast.ProcessBlock -or $ast.CleanBlock -or $ast.EndBlock.Traps) { return }
            $vars = @{}; $targets = [Collections.Generic.List[string]]::new()
            $resolve = {
                param($node)
                if ($node -is [StringConstantExpressionAst]) { return $node.Value }
                if ($node -is [VariableExpressionAst] -and -not $node.Splatted) { return $vars[$node.VariablePath.UserPath] }
                if ($node -isnot [ExpandableStringExpressionAst] -or $node.StringConstantType -notin 'BareWord', 'DoubleQuoted') { return }
                $value = $node.Extent.Text
                if ($value -match '`|""') { return }
                foreach ($part in @($node.NestedExpressions) | Sort-Object { $_.Extent.StartOffset } -Descending) {
                    if ($part -isnot [VariableExpressionAst] -or $null -eq $vars[$part.VariablePath.UserPath]) { return }
                    $at = $part.Extent.StartOffset - $node.Extent.StartOffset
                    $value = $value.Remove($at, $part.Extent.Text.Length).Insert($at, $vars[$part.VariablePath.UserPath])
                }
                if ($node.StringConstantType -eq 'DoubleQuoted') { $value.Substring(1, $value.Length - 2) } else { $value }
            }
            foreach ($statement in $ast.EndBlock.Statements) {
                if ($statement -is [AssignmentStatementAst]) {
                    $left = $statement.Left; $right = $statement.Right
                    if ($statement.Operator -ne 'Equals' -or $left -isnot [VariableExpressionAst] -or
                        $right -isnot [CommandExpressionAst] -or $right.Redirections.Count -or
                        $right.Expression -isnot [StringConstantExpressionAst]) { return }
                    # $HOME = '…' échoue (lecture seule) et la suite viserait le vrai $HOME : aucune variable prédéfinie.
                    $name = $left.VariablePath.UserPath
                    if ($name -notmatch '^[a-z]\w*$' -or (Test-Path "variable:global:$name")) { return }
                    $vars[$name] = $right.Expression.Value
                    continue
                }
                if ($statement -isnot [PipelineAst] -or $statement.Background -or $statement.PipelineElements.Count -ne 1) { return }
                $command = $statement.PipelineElements[0]
                if ($command -isnot [CommandAst] -or $command.InvocationOperator -ne 'Unknown' -or
                    $command.Redirections.Count -or $command.GetCommandName() -ne 'Remove-Item') { return }
                $elements = $command.CommandElements
                for ($i = 1; $i -lt $elements.Count; $i++) {
                    $element = $elements[$i]
                    if ($element -is [CommandParameterAst]) {
                        if ($element.ParameterName -in 'ErrorAction', 'EA' -and -not $element.Argument -and $i + 1 -lt $elements.Count -and $elements[$i + 1] -is [StringConstantExpressionAst]) { $i++; continue }
                        if ($element.ParameterName -eq 'Confirm' -and "$($element.Argument)" -eq '$false') { continue }
                        if ($element.ParameterName -notin 'Recurse', 'Force', 'Path', 'LiteralPath' -or $element.Argument) { return }
                        continue
                    }
                    foreach ($node in $(if ($element -is [ArrayLiteralAst]) { $element.Elements } else { $element })) {
                        $path = & $resolve $node
                        if (-not $path) { return }
                        $targets.Add($path)
                    }
                }
            }
            $targets
        }
        # La même chose pour bash et rm. Une variable n'y est lue qu'entre guillemets doubles : ailleurs, bash la redécoupe.
        function Get-BashTarget([string] $text) {
            $variable = '\$(?:\{(?<n>\w+)\}|(?<n>\w+))'
            $word = "(?:'[^']*'|`"(?:[^`"```$\\]|\\[\w. -]|$variable)*`"|[\w./:@%+,=-]+)"
            $unquote = { param([string] $t) if ($t[0] -in '"', "'") { $t.Substring(1, $t.Length - 2) } else { $t } }
            $reservedBash = '^(?:PATH|IFS|HOME|PWD|OLDPWD|TMPDIR|TEMP|TMP|SHELL|SHELLOPTS|BASHOPTS|BASH_ENV|ENV|CDPATH|GLOBIGNORE|PROMPT_COMMAND|PS[0-4]|FPATH|HISTFILE|HISTCMD|OPTIND|OPTARG|UID|EUID|PPID|BASHPID|GROUPS|RANDOM|SRANDOM|SECONDS|EPOCHSECONDS|EPOCHREALTIME|LINENO|FUNCNAME|DIRSTACK|PIPESTATUS|REPLY|HOSTNAME|HOSTTYPE|OSTYPE|MACHTYPE|SHLVL|USER|LOGNAME|LANG|LC_.*|LD_.*|DYLD_.*|BASH_.*|XDG_.*|POSIXLY_CORRECT|NOCLOBBER|FIGNORE|EXECIGNORE|TIMEFORMAT|TMOUT|COMP_.*|COMSPEC|PATHEXT|SYSTEMROOT|WINDIR|USERPROFILE|APPDATA|LOCALAPPDATA)$'
            $vars = [Collections.Generic.Dictionary[string, string]]::new(); $targets = [Collections.Generic.List[string]]::new()
            foreach ($line in $text -split '\r?\n|;|&&' | ForEach-Object Trim | Where-Object { $_ }) {
                if ($line -cmatch "^(?<name>[A-Za-z]\w*)=(?<value>$word)`$" -and ($Matches['value'][0] -eq "'" -or -not $Matches['value'].Contains('$'))) {
                    $varName = $Matches['name']
                    if ($varName -cmatch $reservedBash -or (Test-Path "env:$varName")) { return }
                    $vars[$varName] = & $unquote $Matches['value']
                    continue
                }
                if ($line -cnotmatch "^rm(?:\s+$word)+`$") { return }
                $endOfOptions = $false
                foreach ($m in [regex]::Matches($line.Substring(2), $word)) {
                    $path = & $unquote $m.Value
                    if ($m.Value[0] -eq '"') {
                        foreach ($used in [regex]::Matches($path, $variable)) { if (-not $vars.ContainsKey($used.Groups['n'].Value)) { return } }
                        $path = [regex]::Replace($path, $variable, { param($used) $vars[$used.Groups['n'].Value] })
                    }
                    if (-not $endOfOptions -and $path -ceq '--') { $endOfOptions = $true }
                    elseif (-not $endOfOptions -and $path -cmatch '^-') { if ($path -cnotmatch '^(-[rRfv]+|--recursive|--force)$') { return } }
                    # Git Bash écrit C:\x sous la forme /c/x.
                    else { $targets.Add($(if ($IsWindows) { $path -replace '^/([a-zA-Z])/', '$1:/' } else { $path })) }
                }
            }
            $targets
        }
        # Strictement sous le dossier donné, sans lien ni jonction sur le chemin.
        function Test-Inside([string] $full, [string] $root) {
            $rel = [IO.Path]::GetRelativePath($root, $full)
            if ($rel -match '^\.\.?([\\/]|$)' -or [IO.Path]::IsPathRooted($rel)) { return $false }
            $at = $root
            foreach ($segment in @('') + ($rel -split '[\\/]')) {
                $at = [IO.Path]::Combine($at, $segment)
                $attributes = [IO.FileInfo]::new($at).Attributes
                if ([int] $attributes -ne -1 -and $attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) { return $false }
            }
            $true
        }
        # Ni joker, ni .. (ou nom fini par un point ou une espace, que Windows efface), ni flux NTFS ; et aucun lien de
        # l'arbre supprimé n'en sort. L'arbre se lit en 3 s au plus : au-delà, la commande n'est pas permise.
        function Test-Deletable([string] $path) {
            if (-not [IO.Path]::IsPathFullyQualified($path) -or $path -match '[*?\[\]]|[. ]([\\/]|$)|^.{2,}:') { return $false }
            $full = [IO.Path]::GetFullPath($path)
            if (-not (Test-Inside $full $scratch)) { return $false }
            $folders = [Collections.Generic.Stack[string]]::new(); $folders.Push($full)
            while ($folders.Count) {
                $folder = [IO.DirectoryInfo]::new($folders.Pop())
                if (-not $folder.Exists) { continue }
                foreach ($entry in $folder.EnumerateFileSystemInfos()) {
                    if ($clock.ElapsedMilliseconds -gt 3000) { return $false }
                    if ($entry.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
                        $target = $entry.ResolveLinkTarget($true)
                        if ($null -eq $target -or -not (Test-Inside $target.FullName $full)) { return $false }
                    }
                    elseif ($entry -is [IO.DirectoryInfo]) { $folders.Push($entry.FullName) }
                }
            }
            $true
        }
        $scratch = Get-Value $ctx.Input 'scratchpad_dir' ''
        if ([IO.Path]::IsPathFullyQualified($scratch) -and (Split-Path $scratch -Leaf) -eq 'scratchpad') {
            $scratch = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetFullPath($scratch))
            $clock = [Diagnostics.Stopwatch]::StartNew()
            # Un dossier illisible ou un lien cassé : pas d'exception, la règle ordinaire s'applique.
            try {
                $targets = @(if ($ctx.ToolName -eq 'PowerShell') { Get-PowerShellTarget $cmd } else { Get-BashTarget $cmd })
                $kept = @($targets | Where-Object { -not (Test-Deletable $_) })
                if ($targets.Count -and -not $kept.Count) { return }
            }
            catch { Write-Debug $_ }
        }

        $state = Get-HarnessStatePath $ctx.SessionId 'destructive'
        # @() autour du if : sans lui, une liste d'un seul élément devient une chaîne, et $seen + $key concatène.
        $seen = @(if (Test-Path $state) { Get-Content $state -Raw | ConvertFrom-Json })
        $key = Get-StringHash $cmd.Trim()
        if ($seen -contains $key) { return }

        ConvertTo-Json -InputObject @($seen + $key) -Compress | Set-Content $state
        @{ Decision = 'deny'; Reason = @'
commande destructive. Avant de la relancer à l'identique :
1. liste précisément ce qui sera supprimé ou modifié ;
2. donne en une ligne la procédure de retour arrière ;
3. cite mot pour mot la demande de l'utilisateur qui justifie cette commande.
Si la demande n'est pas explicite, demande d'abord à l'utilisateur.
'@ }
    }
}
