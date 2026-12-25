<#
.SYNOPSIS
  Deploys Podium to Cloud Run, private behind Identity-Aware Proxy (IAP), with sessions stored
  in a private Cloud Storage bucket. AI features are switched off (PODIUM_AI=off).

.EXAMPLE
  ./deploy/deploy.ps1 -Project my-podium-123 -Friends alice@gmail.com,bob@gmail.com

  Safe to re-run: every step checks or updates what already exists.
  Creates billable resources (Cloud Run, Cloud Build, Artifact Registry, Cloud Storage). For a
  handful of friends this normally stays inside Google Cloud's free tier; set a budget alert anyway.
#>
param(
  [Parameter(Mandatory)] [string] $Project,
  [string]   $Region  = "us-central1",
  [string]   $Service = "podium",
  [string]   $Bucket  = "",
  [string[]] $Friends = @(),
  # Gemini through Vertex AI with the service's own identity (no API key). Billed per use;
  # each person is limited to PODIUM_DAILY_AI_LIMIT coaching runs a day.
  [switch]   $Ai
)
$ErrorActionPreference = "Stop"
function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Run { & gcloud @args; if ($LASTEXITCODE -ne 0) { throw "gcloud $($args -join ' ') failed" } }

if (-not $Bucket) { $Bucket = "$Project-podium-data" }
$Root = Split-Path $PSScriptRoot -Parent

Step "Project $Project"
Run config set project $Project --quiet
$ProjectNumber = (& gcloud projects describe $Project --format="value(projectNumber)")
$Me = (& gcloud config get-value account 2>$null)

Step "Enabling APIs (Cloud Run, Cloud Build, Artifact Registry, IAP, Storage)"
Run services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com iap.googleapis.com storage.googleapis.com

Step "Private bucket gs://$Bucket"
& gcloud storage buckets describe "gs://$Bucket" *> $null
if ($LASTEXITCODE -ne 0) {
  Run storage buckets create "gs://$Bucket" --location=$Region --uniform-bucket-level-access --public-access-prevention
}

Step "Service account for the app (can only read/write its own bucket)"
$Sa = "podium-run@$Project.iam.gserviceaccount.com"
& gcloud iam service-accounts describe $Sa *> $null
if ($LASTEXITCODE -ne 0) { Run iam service-accounts create podium-run --display-name="Podium on Cloud Run" }
Run storage buckets add-iam-policy-binding "gs://$Bucket" --member="serviceAccount:$Sa" --role=roles/storage.objectAdmin --quiet | Out-Null

if ($Ai) {
  Step "AI: Vertex AI for the app's service account"
  Run services enable aiplatform.googleapis.com
  Run projects add-iam-policy-binding $Project --member="serviceAccount:$Sa" --role=roles/aiplatform.user --condition=None --quiet | Out-Null
}

Step "Letting Cloud Build build the container (new projects start without this)"
Run projects add-iam-policy-binding $Project --member="serviceAccount:$ProjectNumber-compute@developer.gserviceaccount.com" --role=roles/run.builder --condition=None --quiet | Out-Null

Step "Building and deploying (Cloud Build builds the Dockerfile; takes ~5-8 minutes the first time)"
$envVars = "PODIUM_REQUIRE_IAP=1,PODIUM_BUCKET=$Bucket,PODIUM_MAX_UPLOAD_MB=30,PODIUM_DAILY_AI_LIMIT=20"
if ($Ai) { $envVars += ",PODIUM_AI=on,PODIUM_USE_VERTEX=1,GOOGLE_CLOUD_PROJECT=$Project,GOOGLE_CLOUD_LOCATION=$Region" }
else     { $envVars += ",PODIUM_AI=off" }
Run beta run deploy $Service `
  --source $Root --region $Region `
  --service-account $Sa `
  --no-allow-unauthenticated --iap `
  --set-env-vars $envVars `
  --memory 2Gi --cpu 1 --cpu-boost --concurrency 4 --timeout 300 `
  --min-instances 0 --max-instances 2 `
  --quiet

Step "Letting IAP call the service"
Run run services add-iam-policy-binding $Service --region $Region `
  --member="serviceAccount:service-$ProjectNumber@gcp-sa-iap.iam.gserviceaccount.com" --role=roles/run.invoker --quiet | Out-Null

Step "Who can sign in"
$People = @($Me) + $Friends | Where-Object { $_ } | Select-Object -Unique
foreach ($p in $People) {
  Write-Host "  + $p"
  Run iap web add-iam-policy-binding --resource-type=cloud-run --service=$Service --region=$Region `
    --member="user:$p" --role=roles/iap.httpsResourceAccessor --quiet | Out-Null
}

$Url = (& gcloud run services describe $Service --region $Region --format="value(status.url)")
Write-Host "`nDone. Share this link with the people above:" -ForegroundColor Green
Write-Host "  $Url"
Write-Host "Anyone else who opens it is asked to sign in with Google and then refused."
