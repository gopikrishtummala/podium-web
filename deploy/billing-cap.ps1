<#
.SYNOPSIS
  Hard monthly spending cap for the project. A Cloud Billing budget sends spend updates to a
  Pub/Sub topic; the billing-cap function unlinks billing once actual cost reaches the budget,
  which stops every billable service in the project.

  To bring the app back after a cap: Billing -> Account management -> link podium's project
  again (or raise the budget first). Data in Cloud Storage is kept while billing is off, but
  Google may delete resources if a project stays without billing for a long time.

  Budget data lags actual usage by hours, so spend can overshoot the cap slightly. The app's
  own AI cap (PODIUM_AI_MONTHLY_USD, default $10) is exact and acts first for AI.

.EXAMPLE
  ./deploy/billing-cap.ps1 -Project my-podium-123 -BillingAccount 01XXXX-XXXXXX-XXXXXX -Usd 30
  ./deploy/billing-cap.ps1 ... -DryRun     # verify permissions without the risk of disabling billing
#>
param(
  [Parameter(Mandatory)] [string] $Project,
  [Parameter(Mandatory)] [string] $BillingAccount,
  [int]    $Usd = 30,
  [string] $Region = "us-central1",
  [switch] $DryRun
)
$ErrorActionPreference = "Stop"
function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Run { & gcloud @args; if ($LASTEXITCODE -ne 0) { throw "gcloud $($args -join ' ') failed" } }

$Number = (& gcloud projects describe $Project --format="value(projectNumber)")
$Sa = "billing-cap@$Project.iam.gserviceaccount.com"

Step "APIs"
Run services enable pubsub.googleapis.com cloudfunctions.googleapis.com cloudbilling.googleapis.com eventarc.googleapis.com cloudresourcemanager.googleapis.com billingbudgets.googleapis.com --project $Project

Step "Topic and service account"
& gcloud pubsub topics describe billing-cap --project $Project *> $null
if ($LASTEXITCODE -ne 0) { Run pubsub topics create billing-cap --project $Project }
& gcloud iam service-accounts describe $Sa --project $Project *> $null
if ($LASTEXITCODE -ne 0) { Run iam service-accounts create billing-cap --display-name="Disables billing at the budget cap" --project $Project }
# Unlinking billing needs resourcemanager.projects.deleteBillingAssignment, in Project Billing Manager.
Run projects add-iam-policy-binding $Project --member="serviceAccount:$Sa" --role=roles/billing.projectManager --condition=None --quiet | Out-Null
# Pub/Sub signs the push requests as this account.
Run iam service-accounts add-iam-policy-binding $Sa --project $Project --member="serviceAccount:service-$Number@gcp-sa-pubsub.iam.gserviceaccount.com" --role=roles/iam.serviceAccountTokenCreator --quiet | Out-Null

Step "Function (dry run: $DryRun)"
Run functions deploy billing-cap --gen2 --runtime=python312 --region=$Region --source="$PSScriptRoot/billing-cap" --entry-point=cap `
  --trigger-topic=billing-cap --service-account=$Sa --trigger-service-account=$Sa `
  --set-env-vars="TARGET_PROJECT=$Project,DRY_RUN=$([int][bool]$DryRun)" --max-instances=1 --memory=256Mi `
  --no-allow-unauthenticated --project $Project --quiet
Run run services add-iam-policy-binding billing-cap --region $Region --project $Project --member="serviceAccount:$Sa" --role=roles/run.invoker --quiet | Out-Null

Step "Budget `$$Usd/month with alerts, wired to the cap"
$existing = (& gcloud billing budgets list --billing-account=$BillingAccount --billing-project=$Project --filter="displayName~'^Podium'" --format="value(name)")
$rules = @("--threshold-rule=percent=0.5", "--threshold-rule=percent=0.9", "--threshold-rule=percent=1.0", "--threshold-rule=percent=1.0,basis=forecasted-spend")
if ($existing) {
  Run billing budgets update ($existing -split "/")[-1] --billing-account=$BillingAccount --budget-amount="$($Usd)USD" `
    --notifications-rule-pubsub-topic="projects/$Project/topics/billing-cap" --billing-project=$Project
} else {
  Run billing budgets create --billing-account=$BillingAccount "--display-name=Podium - $Usd USD/month" --budget-amount="$($Usd)USD" `
    --filter-projects="projects/$Project" --calendar-period=month @rules `
    --notifications-rule-pubsub-topic="projects/$Project/topics/billing-cap" --billing-project=$Project
}
Write-Host "`nCap active: billing on $Project is disabled when this month's cost reaches `$$Usd." -ForegroundColor Green
