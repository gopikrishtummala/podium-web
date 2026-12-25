<#
.SYNOPSIS
  Shows Podium usage across IAP users and GCS sessions/AI spend.
.EXAMPLE
  ./deploy/dashboard.ps1
  ./deploy/dashboard.ps1 -User alice@gmail.com -Limit 20
  ./deploy/dashboard.ps1 -Local
#>
param(
  [string] $Project = "",
  [string] $Region  = "us-central1",
  [string] $Service = "podium",
  [string] $Bucket  = "",
  [string] $User    = "",
  [int]    $Limit   = 12,
  [switch] $Local,
  [switch] $Json
)

$Root = Split-Path $PSScriptRoot -Parent
$Py = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $Py)) { $Py = "python" }

$cmdArgs = @((Join-Path $PSScriptRoot "dashboard.py"), "--region", $Region, "--service", $Service, "--limit", $Limit)
if ($Project) { $cmdArgs += @("--project", $Project) }
if ($Bucket)  { $cmdArgs += @("--bucket", $Bucket) }
if ($User)    { $cmdArgs += @("--user", $User) }
if ($Local) { $cmdArgs += "--local" }
if ($Json)  { $cmdArgs += "--json" }

& $Py @cmdArgs
