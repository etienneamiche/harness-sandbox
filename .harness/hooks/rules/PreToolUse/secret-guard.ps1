using namespace System.Management.Automation.Language
# secret-guard : un agent ne lit jamais un secret en clair (cadrage §17, couche 3).
# Au mieux de ses moyens : une commande détournée peut passer. Les vraies garanties
# sont l'absence de secret en clair sur le disque et gitleaks au commit.
# L'outil Read n'est pas branché sur ce hook (latence : c'est l'outil le plus appelé) :
# les règles `permissions.deny` de settings.json le couvrent nativement. La règle reste
# capable de le traiter, pour les autotests et si on rebranche Read.
@{
    Name     = 'secret-guard'
    Event    = 'PreToolUse'
    Tools    = 'Read|Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell'
    Profiles = 'minimal', 'standard', 'strict'
    Kind     = 'guard'
    Run      = {
        param($ctx)
        $config = $ctx.Config
        $secretPaths = @(Get-Value $config 'secretPaths' @())
        $allowPaths = @(Get-Value $config 'secretPathsAllow' @())

        if ($ctx.ToolName -in 'Bash', 'PowerShell') {
            $cmd = Get-Value $ctx.ToolInput 'command' ''
            foreach ($p in @(Get-Value $config 'secretCommands' @())) {
                if ($cmd -match $p) {
                    return @{ Decision = 'deny'; Reason = "cette commande exposerait un secret en clair. Les secrets s'injectent dans le processus qui en a besoin (sops exec-env, launch.ps1), jamais dans la sortie d'une commande." }
                }
            }
            # `$g.Key` ou `_certificates.Pem` ressemble à un fichier de clé. Ce qui est à coup sûr du code est effacé :
            #  - PowerShell : le nom d'une propriété, d'après son analyseur (`Get-Content server.key` et "$d.key" n'en sont pas) ;
            #  - l'accès à une propriété, sans séparateur de chemin, dans le texte qu'une commande écrit dans un fichier de
            #    code. Elle ne doit rien faire d'autre : le fichier écrit pourrait sinon être lancé dans la foulée.
            $text = [Text.StringBuilder]::new($cmd)
            if ($cmd -match '\.(pem|key|pfx|p12)\b') {
                $codeFile = '\.(?:cs|razor|cshtml|[cm]?[jt]s|[jt]sx|ps1|psm1|py|html|s?css|md)'
                $property = '(?<![\w/\\.~*$-])(?:[\w$][\w$.?!\[\]]*|(?<=[)\]])[?!]?)\.(?:pem|key|pfx|p12)(?![\w/\\])'
                $hide = { param([int] $at, [int] $length) [void] $text.Remove($at, $length).Insert($at, ' ', $length) }
                $hideProperties = { param([int] $at, [string] $body) foreach ($m in [regex]::Matches($body, $property, 'IgnoreCase')) { & $hide ($at + $m.Index) $m.Length } }
                if ($ctx.ToolName -eq 'PowerShell') {
                    $errors = $null
                    $ast = [Parser]::ParseInput($cmd, [ref] $null, [ref] $errors)
                    $nodes = @(if (-not $errors) { $ast.FindAll({ $true }, $true) })
                    # Une commande connue peut être redéfinie par une fonction ou un alias : aucune propriété n'est alors effacée.
                    $redefined = $cmd -match '\b(function|alias):' -or @($nodes | Where-Object {
                            $_ -is [FunctionDefinitionAst] -or ($_ -is [CommandAst] -and $_.GetCommandName() -match '(^|\\)((set|new|import)-alias|sal|nal|ipal)$')
                        }).Count
                    foreach ($node in $(if (-not $redefined) { $nodes })) {
                        if ($node -isnot [MemberExpressionAst] -or $node.Member -isnot [StringConstantExpressionAst] -or $node.Member.StringConstantType -ne 'BareWord') { continue }
                        # Le texte d'un bloc peut partir vers un autre programme (ssh hote "$({ … })"), où ce n'est plus une propriété :
                        # seuls comptent les blocs qu'une commande connue exécute, pas ceux qu'elle reçoit comme donnée
                        # (-InputObject { … }, % Insert 0 { … }), ni un bloc posé dans un autre bloc.
                        $known = $true; $inBlock = $false
                        for ($up = $node.Parent; $up -and $known; $up = $up.Parent) {
                            if ($up -is [ScriptBlockExpressionAst]) { $known = -not $inBlock; $inBlock = $true }
                            elseif ($inBlock -and $up -is [CommandAst]) {
                                $inBlock = $false; $name = $up.GetCommandName()
                                $known = $name -in 'ForEach-Object', '%', 'Where-Object', '?', 'Sort-Object', 'Group-Object', 'Select-Object' -and -not @($up.CommandElements | Select-Object -Skip 1 | Where-Object {
                                        if ($_ -is [CommandParameterAst]) { $_.ParameterName -match '^(i|ar)' } else { $name -in 'ForEach-Object', '%' -and $_ -isnot [ScriptBlockExpressionAst] }
                                    }).Count
                            }
                        }
                        if ($known -and -not $inBlock) { & $hide $node.Member.Extent.StartOffset $node.Member.Extent.Text.Length }
                    }
                    # Une écriture de code et rien d'autre : chaque nœud du script est d'un type connu, chaque commande est une
                    # écriture vers un fichier de code, Set-Location ou Join-Path, et chaque variable est simple.
                    $types = 'ScriptBlockAst', 'NamedBlockAst', 'AssignmentStatementAst', 'PipelineAst', 'CommandAst', 'CommandExpressionAst', 'CommandParameterAst',
                        'StringConstantExpressionAst', 'ExpandableStringExpressionAst', 'VariableExpressionAst', 'ParenExpressionAst'
                    $isCodeFile = { param($target) $target -and $target.Extent.Text -match "^(?!@)(?:[^:]|(?<=^|['`"(])[a-z]:[\\/])*$codeFile[`"']?\)?$" }
                    $writes = 0; $others = 0
                    foreach ($node in $nodes) {
                        if ($node -is [InvokeMemberExpressionAst]) {
                            # Le type et le nom de la méthode sont lus ici, avec l'appel.
                            if ($node.Extent.Text -match '^\[(System\.)?IO\.File\]::(Write|Append)AllText\(' -and $node.Arguments -and $node.Arguments.Count -gt 0 -and (& $isCodeFile $node.Arguments[0])) { $writes++ } else { $others++ }
                        }
                        elseif ($node -is [TypeExpressionAst]) { if ($node.Parent -isnot [InvokeMemberExpressionAst]) { $others++ } }
                        elseif ($node.GetType().Name -notin $types -or ($node -is [PipelineAst] -and $node.Background)) { $others++ }
                        elseif ($node -is [AssignmentStatementAst]) {
                            # $x = '…' ou $x = Join-Path …, seulement.
                            $right = $node.Right
                            $simple = ($right -is [CommandExpressionAst] -and $right.Expression -is [StringConstantExpressionAst]) -or
                                ($right -is [PipelineAst] -and $right.PipelineElements.Count -eq 1 -and $right.PipelineElements[0] -is [CommandAst] -and $right.PipelineElements[0].GetCommandName() -eq 'Join-Path')
                            if ($node.Operator -ne 'Equals' -or $node.Left -isnot [VariableExpressionAst] -or -not $simple) { $others++ }
                        }
                        elseif ($node -is [CommandExpressionAst]) {
                            # Ailleurs, une expression n'est que l'entrée d'une écriture, ou WriteAllText.
                            if ($node.Parent -is [PipelineAst] -and $node.Parent.PipelineElements.Count -eq 1 -and $node.Expression -isnot [InvokeMemberExpressionAst]) { $others++ }
                        }
                        elseif ($node -is [VariableExpressionAst]) { if ($node.Splatted -or $node.VariablePath.UserPath -notmatch '^\w+$') { $others++ } }
                        elseif ($node -is [CommandParameterAst]) { if ($node.ParameterName -notin 'Path', 'LiteralPath', 'FilePath', 'ChildPath', 'Value', 'InputObject', 'Encoding', 'Force', 'NoNewline', 'Append') { $others++ } }
                        elseif ($node -is [CommandAst]) {
                            $name = $node.GetCommandName()
                            if ($node.InvocationOperator -ne 'Unknown') { $others++ }
                            elseif ($name -in 'Set-Content', 'Add-Content', 'Out-File') {
                                $allowedParams = if ($name -eq 'Out-File') { 'FilePath', 'LiteralPath', 'InputObject', 'Encoding', 'Force', 'NoNewline', 'Append' }
                                    else { 'Path', 'LiteralPath', 'Value', 'Encoding', 'Force', 'NoNewline' }
                                $paramNames = @($node.CommandElements | Where-Object { $_ -is [CommandParameterAst] } | ForEach-Object ParameterName)
                                $targetParams = @($paramNames | Where-Object { $_ -in 'Path', 'LiteralPath', 'FilePath' })
                                $allKnown = -not @($paramNames | Where-Object { $_ -notin $allowedParams }).Count
                                if ($allKnown -and $targetParams.Count -le 1 -and ([Collections.Generic.HashSet[string]]::new([string[]] $paramNames, [StringComparer]::OrdinalIgnoreCase).Count -eq $paramNames.Count)) {
                                    try { $bound = [StaticParameterBinder]::BindCommand($node, $true).BoundParameters } catch { $bound = @{} }
                                    $target = @(foreach ($p in 'Path', 'LiteralPath', 'FilePath') { if ($bound.ContainsKey($p)) { $bound[$p].Value } })
                                    if ($target.Count -eq 1 -and (& $isCodeFile $target[0])) { $writes++ } else { $others++ }
                                }
                                else { $others++ }
                            }
                            elseif ($name -notin 'Set-Location', 'cd', 'Join-Path') { $others++ }
                        }
                    }
                    if ($writes -and -not $others) {
                        foreach ($node in $nodes) {
                            if ($node -is [StringConstantExpressionAst] -and "$($node.StringConstantType)" -like '*HereString') { & $hideProperties $node.Extent.StartOffset $node.Extent.Text }
                        }
                    }
                }
                else {
                    # Rien que des `cat > fichier <<'FIN'` à la suite, après un `cd` ou un `mkdir -p` éventuel.
                    $path = '(?:"[\w./:~$@+ \[\]-]+"|[\w./:~$@+-]+)'
                    $file = "(?:`"(?:[a-zA-Z]:/)?[\w./~`$@+ \[\]-]+$codeFile`"|(?:[a-zA-Z]:/)?[\w./~`$@+-]+$codeFile)"
                    $write = "cat (?:>>? ?$file <<'(?<d>\w+)'|<<'(?<d>\w+)' >>? ?$file)\r?\n(?<body>(?>(?:(?!\k<d>\r?(?:\n|\z))[^\n]*\n)*))\k<d>(?:\s*\r?\n\s*|\z)"
                    $written = [regex]::Match($cmd, "\A\s*(?:(?:cd|mkdir -p) $path\s*(?:&&|;|\n)\s*)*(?:$write)+\z")
                    foreach ($body in $written.Groups['body'].Captures) { & $hideProperties $body.Index $body.Value }
                }
            }
            # Le moindre jeton de la commande qui désigne un fichier secret suffit.
            foreach ($token in "$text" -split '[\s"''`;|&<>()]+' | Where-Object { $_ }) {
                $t = $token -replace '\\', '/'
                if ((Test-AnyMatch $t $secretPaths) -and -not (Test-AnyMatch $t $allowPaths)) {
                    return @{ Decision = 'deny'; Reason = "la commande touche un fichier secret ('$token'). Un agent ne lit ni ne manipule les secrets : demander à l'utilisateur." }
                }
            }
            return
        }

        $path = Get-Value $ctx.ToolInput 'file_path' (Get-Value $ctx.ToolInput 'notebook_path' '')
        $full = ($path -replace '\\', '/')
        if ((Test-AnyMatch $full $secretPaths) -and -not (Test-AnyMatch $full $allowPaths)) {
            @{ Decision = 'deny'; Reason = "'$path' est un fichier secret : un agent ne le lit ni ne l'écrit. Demander à l'utilisateur." }
        }
    }
}
