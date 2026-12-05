# Propio Tracker — Zero-Install Windows Auto-Bridge (PowerShell)
# Run with: powershell -ExecutionPolicy Bypass -File Start-PropioAutoBridge.ps1
# Works on any Windows 10/11 PC WITHOUT installing Node.js or Python!

$Port = 47832
$Prefix = "http://127.0.0.1:$Port/"
$Browsers = @('chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe', 'vivaldi.exe', 'arc.exe')
$EpochDiffMs = 11644473600000

function Convert-FileTimeToMs($ft) {
    if (-not $ft -or [int64]$ft -le 0) { return 0 }
    return [int64]([math]::Floor(([int64]$ft / 10000) - $EpochDiffMs))
}

function Get-MediaStateJson {
    $ErrorActionPreference = 'SilentlyContinue'
    function Read-Device($dev) {
        $items = @()
        $base = "HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$dev\NonPackaged"
        if (Test-Path $base) {
            Get-ChildItem $base | ForEach-Object {
                $name = $_.PSChildName.ToLower()
                foreach ($b in $Browsers) {
                    if ($name.EndsWith($b)) {
                        $st = [int64]($_.GetValue('LastUsedTimeStart'))
                        $sp = [int64]($_.GetValue('LastUsedTimeStop'))
                        $items += @{
                            browser = $b.Replace('.exe', '')
                            active  = [bool]($st -gt 0 -and $sp -eq 0)
                            startMs = (Convert-FileTimeToMs $st)
                            stopMs  = (Convert-FileTimeToMs $sp)
                        }
                    }
                }
            }
        }
        return ,$items
    }

    $mic = Read-Device 'microphone'
    $cam = Read-Device 'webcam'
    $activeMic = @($mic | Where-Object { $_.active })
    $activeCam = @($cam | Where-Object { $_.active })

    $micBrowsers = @($activeMic | ForEach-Object { $_.browser } | Select-Object -Unique)
    $camBrowsers = @($activeCam | ForEach-Object { $_.browser } | Select-Object -Unique)
    $activeBrowsers = @(@($micBrowsers + $camBrowsers) | Select-Object -Unique)

    $starts = @(@($activeMic + $activeCam) | ForEach-Object { $_.startMs } | Where-Object { $_ -gt 0 })
    $activeSinceMs = if ($starts.Count -gt 0) { ($starts | Measure-Object -Minimum).Minimum } else { $null }

    $stops = @(@($mic + $cam) | ForEach-Object { $_.stopMs } | Where-Object { $_ -gt 0 })
    $lastStopMs = if ($stops.Count -gt 0) { ($stops | Measure-Object -Maximum).Maximum } else { $null }

    $payload = @{
        ok             = $true
        version        = '2.0.0-ps'
        platform       = 'win32'
        timestamp      = [int64]([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
        micActive      = ($activeMic.Count -gt 0)
        camActive      = ($activeCam.Count -gt 0)
        activeBrowsers = $activeBrowsers
        micBrowsers    = $micBrowsers
        camBrowsers    = $camBrowsers
        activeSinceMs  = $activeSinceMs
        lastStopMs     = $lastStopMs
        raw            = @{ mic = $mic; cam = $cam }
    }
    return ($payload | ConvertTo-Json -Compress -Depth 5)
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "====================================================" -ForegroundColor Green
Write-Host " Propio Tracker - Windows Auto-Bridge Connected!" -ForegroundColor Green
Write-Host " Listening on $Prefix" -ForegroundColor Cyan
Write-Host " Monitoring Browser Mic (OPI) & Webcam (VRI)" -ForegroundColor Gray
Write-Host " Keep this window minimized while interpreting." -ForegroundColor Yellow
Write-Host "====================================================" -ForegroundColor Green

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Req = $Context.Request
        $Res = $Context.Response

        $Origin = if ($Req.Headers['Origin']) { $Req.Headers['Origin'] } else { '*' }
        $Res.Headers.Add('Access-Control-Allow-Origin', $Origin)
        $Res.Headers.Add('Vary', 'Origin')
        $Res.Headers.Add('Access-Control-Allow-Methods', 'GET, OPTIONS')
        $Res.Headers.Add('Access-Control-Allow-Headers', 'Content-Type, Cache-Control')
        $Res.Headers.Add('Access-Control-Allow-Private-Network', 'true')

        if ($Req.HttpMethod -eq 'OPTIONS') {
            $Res.StatusCode = 204
            $Res.Close()
            continue
        }

        $Json = Get-MediaStateJson
        $Bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
        $Res.StatusCode = 200
        $Res.ContentType = 'application/json'
        $Res.Headers.Add('Cache-Control', 'no-store')
        $Res.ContentLength64 = $Bytes.Length
        $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
        $Res.Close()
    }
} finally {
    $Listener.Stop()
}
