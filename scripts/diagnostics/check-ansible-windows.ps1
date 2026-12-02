param([switch]$Inventory,[switch]$Candidates)

$ErrorActionPreference = 'Stop'
$sourceFolder = (Resolve-Path '.sreda/ansible-windows-specs').Path

function Get-ModuleSpec {
    param([string]$Path)
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($Path, [ref]$tokens, [ref]$errors)
    if ($errors.Count) { throw "PowerShell parse error in $Path" }
    $call = $ast.Find({
        param($Node)
        $Node -is [System.Management.Automation.Language.InvokeMemberExpressionAst] -and
            $Node.Expression.Extent.Text -eq '[Ansible.Basic.AnsibleModule]' -and $Node.Member.Extent.Text -eq 'Create'
    }, $true)
    if (!$call -or $call.Arguments.Count -ne 2 -or $call.Arguments[1].Extent.Text -ne '$spec') {
        throw "Unsupported specification entry point in $Path"
    }
    $assignment = $ast.Find({
        param($Node)
        $Node -is [System.Management.Automation.Language.AssignmentStatementAst] -and $Node.Left.Extent.Text -eq '$spec'
    }, $true)
    if (!$assignment) { throw "Specification is missing in $Path" }
    $literal = $assignment.Right.Find({
        param($Node)
        $Node -is [System.Management.Automation.Language.HashtableAst]
    }, $false)
    if (!$literal) { throw "Specification is dynamic in $Path" }
    $literal
}

if ($Inventory) {
    $modules = @{}
    Get-ChildItem -LiteralPath $sourceFolder -Filter '*.ps1' | ForEach-Object {
        try { $modules['ansible.windows.' + $_.BaseName] = (Get-ModuleSpec $_.FullName).SafeGetValue() }
        catch { Write-Verbose $_.Exception.Message }
    }
    $modules | ConvertTo-Json -Depth 80 |
        Set-Content -LiteralPath '.sreda/ansible-windows-specs/inventory.json' -Encoding utf8
    Write-Output "$($modules.Count) complete literal Windows argument specs"
    return
}

$references = @((Get-ChildItem -LiteralPath (Join-Path $PSHOME 'ref') -Filter '*.dll').FullName)
$references += @('System.Management.Automation.dll','Newtonsoft.Json.dll','System.Diagnostics.EventLog.dll') |
    ForEach-Object { Join-Path $PSHOME $_ }
Add-Type -Path (Join-Path $sourceFolder 'Ansible.Basic.cs') -ReferencedAssemblies $references -CompilerOptions '/define:CORECLR','/nowarn:1701,1702'
[Ansible.Basic.AnsibleModule]::Exit = { param($Status) throw "Ansible validation stopped with code $Status" }

function Invoke-ArgumentValidation {
    param($Spec, [System.Collections.IDictionary]$Arguments)
    $global:complex_args = @{_ansible_no_log = $true}
    foreach ($key in $Arguments.Keys) { $global:complex_args[$key] = $Arguments[$key] }
    $buffer = [IO.StringWriter]::new()
    $output = [Console]::Out
    $message = $null
    [Console]::SetOut($buffer)
    try { [void][Ansible.Basic.AnsibleModule]::Create(@(), $Spec.SafeGetValue()) }
    catch { $message = $_.Exception.Message }
    finally {
        [Console]::SetOut($output)
        Remove-Variable complex_args -Scope Global
    }
    if ($message) {
        $result = $buffer.ToString() | ConvertFrom-Json
        if (!$result.failed -or $result.msg -like 'internal error:*') { throw $message }
        return $result.msg
    }
}

$expected = @{
    choice = 'must be one of|value.*(?:not|invalid)|choices'
    'list-choice' = 'must be one or more of|value.*(?:not|invalid)|choices'
    bool = 'unable to convert to bool'
    int = 'unable to convert to int'
    dict = 'unable to convert to dict'
    required = 'missing required arguments?'
    'one-of' = 'one of .*required'
    exclusive = 'mutually exclusive'
    'required-if' = 'required when|required if|following (?:are|is) missing'
    'required-by' = 'required by|requires'
    together = 'required together'
}
$fixtures = Get-Content -LiteralPath 'src/shared/ansible-platform-modules.json' -Raw | ConvertFrom-Json -AsHashtable
$verified = @{}
$excluded = @{}
foreach ($moduleName in $fixtures.Keys) {
    if (!$moduleName.StartsWith('ansible.windows.')) { continue }
    $name = $moduleName.Substring('ansible.windows.'.Length)
    $spec = Get-ModuleSpec (Join-Path $sourceFolder ($name + '.ps1'))
    foreach ($rule in $fixtures[$moduleName].rules) {
        $code = (@($moduleName, $rule.kind) + @($rule.keys) + @($rule.conditionId) | Where-Object { $_ }) -join '/'
        $bad = Invoke-ArgumentValidation $spec $rule.before
        $good = Invoke-ArgumentValidation $spec $rule.after
        if ($good -or !$bad -or $bad -notmatch $expected[$rule.kind]) {
            if ($Candidates) { $excluded[$code] = @{before=$bad;after=$good}; continue }
            throw "$code before [$bad] after [$good]"
        }
        $verified[$code] = @{ before=$rule.before; after=$rule.after; errors=@($bad) }
    }
}
if ($Candidates) {
    $excluded | ConvertTo-Json -Depth 10 |
        Set-Content -LiteralPath '.sreda/ansible-windows-specs/excluded.json' -Encoding utf8
    Write-Output "$($verified.Count) accepted pairs, $($excluded.Count) excluded pairs"
    return
}
$inputs = Get-Content -LiteralPath 'scripts/diagnostics/ansible-platform-inputs.json' -Raw | ConvertFrom-Json
$hashes = @{}
foreach ($file in $inputs) { $hashes[$file] = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }
$receipt = @{
    mode='Ansible.Basic'; version='2.20.0'; hashes=$hashes; verified=$verified
    sources=@{'ansible.windows'='d1452eb1fa6b55ec75a81be32daa08e9ab0d5086dc3ad5ec8687e3a80b366422'}
}
$receipt | ConvertTo-Json -Depth 80 |
    Set-Content -LiteralPath '.sreda/diagnostic-audit/ansible-platform-windows.json' -Encoding utf8
Write-Output "$($verified.Count) rejected/corrected pairs with Ansible.Basic"
