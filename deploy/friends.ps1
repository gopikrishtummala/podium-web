<#
.SYNOPSIS
  Add, remove or list the Google accounts that can open Podium.

.EXAMPLE
  ./deploy/friends.ps1 -Add carol@gmail.com
  ./deploy/friends.ps1 -Remove bob@gmail.com
  ./deploy/friends.ps1            # list
#>
param(
  [string[]] $Add = @(),
  [string[]] $Remove = @(),
  [string] $Region = "us-central1",
  [string] $Service = "podium"
)
$ErrorActionPreference = "Stop"
$common = @("--resource-type=cloud-run", "--service=$Service", "--region=$Region")
foreach ($p in $Add) {
  & gcloud iap web add-iam-policy-binding @common --member="user:$p" --role=roles/iap.httpsResourceAccessor --quiet | Out-Null
  Write-Host "+ $p"
}
foreach ($p in $Remove) {
  & gcloud iap web remove-iam-policy-binding @common --member="user:$p" --role=roles/iap.httpsResourceAccessor --quiet | Out-Null
  Write-Host "- $p"
}
if ($Add) {
  Write-Host "`nAlso add new people as Test users (the sign-in screen is in Testing mode, which only admits them):" -ForegroundColor Yellow
  Write-Host "  https://console.cloud.google.com/auth/audience  ->  Test users  ->  + Add users"
}
& gcloud iap web get-iam-policy @common --flatten="bindings[].members" --filter="bindings.role:roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
