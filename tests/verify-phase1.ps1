# Phase 1 Verification Script - WiFi Guard
# Verifies directories, documentation, git config, .env.example safety, and absence of secrets.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$failures = @()

Write-Output "=== WiFi Guard Phase 1 Verification ==="
Write-Output "Repository Root: $root"

$requiredDirs = @(
    'frontend',
    'backend',
    'android',
    'database',
    'docs',
    'scripts',
    'tests'
)

foreach ($dir in $requiredDirs) {
    $full = Join-Path $root $dir
    if (-not (Test-Path -Path $full -PathType Container)) {
        $failures += "Missing directory: $dir"
    } else {
        Write-Output "[PASS] Directory exists: $dir"
    }
}

$requiredFiles = @(
    '.gitignore',
    'README.md',
    '.env.example',
    'docs/PROJECT_OVERVIEW.md',
    'docs/SYSTEM_ARCHITECTURE.md',
    'docs/TECHNOLOGY_STACK.md',
    'docs/DATABASE_PLAN.md',
    'docs/NETWORK_INTEGRATION.md',
    'docs/ANDROID_INTEGRATION.md',
    'docs/SECURITY_REQUIREMENTS.md',
    'docs/DEVELOPMENT_ROADMAP.md'
)

foreach ($file in $requiredFiles) {
    $full = Join-Path $root $file
    if (-not (Test-Path -Path $full -PathType Leaf)) {
        $failures += "Missing file: $file"
    } else {
        Write-Output "[PASS] File exists: $file"
    }
}

# Verify .env does not exist
if (Test-Path -Path (Join-Path $root '.env')) {
    $failures += "Unexpected .env file present in Phase 1"
} else {
    Write-Output "[PASS] No .env file present"
}

# Verify .env.example has no populated secret values
$envLines = Get-Content -Path (Join-Path $root '.env.example') | Where-Object { $_ -match '^[A-Z0-9_]+=' }
$nonEmptyVars = $envLines | Where-Object { $_ -notmatch '^[A-Z0-9_]+=$' }
if ($nonEmptyVars.Count -gt 0) {
    $failures += ".env.example contains non-empty values: $($nonEmptyVars -join ', ')"
} else {
    Write-Output "[PASS] .env.example contains variable names only ($($envLines.Count) variables)"
}

# Verify Mermaid diagram exists in SYSTEM_ARCHITECTURE.md
$sysArch = Get-Content -Path (Join-Path $root 'docs/SYSTEM_ARCHITECTURE.md') -Raw
if ($sysArch -notmatch '```mermaid') {
    $failures += "SYSTEM_ARCHITECTURE.md missing Mermaid diagram"
} else {
    Write-Output "[PASS] Mermaid diagram present in docs/SYSTEM_ARCHITECTURE.md"
}

# Verify Git repository
if (-not (Test-Path -Path (Join-Path $root '.git') -PathType Container)) {
    $failures += "Git repository not initialized (.git missing)"
} else {
    Push-Location $root
    $gitStatus = git status --porcelain
    $trackedEnv = git ls-files | Where-Object { $_ -match '^\.env($|\.)' -and $_ -ne '.env.example' }
    Pop-Location
    if ($trackedEnv) {
        $failures += "Secret env files tracked in git: $($trackedEnv -join ', ')"
    } else {
        Write-Output "[PASS] No secret .env files tracked in Git"
    }
    if ($gitStatus) {
        $failures += "Uncommitted changes present in Git working tree"
    } else {
        Write-Output "[PASS] Git working tree is clean"
    }
}

if ($failures.Count -gt 0) {
    Write-Error ("Phase 1 verification FAILED:`n - " + ($failures -join "`n - "))
    exit 1
}

Write-Output "=== ALL PHASE 1 CHECKS PASSED ==="
exit 0
