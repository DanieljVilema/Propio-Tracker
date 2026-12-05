#!/usr/bin/env node
/**
 * Propio Tracker — Local OS Mic & Camera Auto-Bridge (Windows)
 * Zero npm dependencies. Reads Windows CapabilityAccessManager Registry keys
 * to detect when your browser (Chrome, Edge, Brave, Firefox, Opera) opens
 * a Microphone (OPI) or Webcam (VRI) session without touching Propio's DOM.
 *
 * Exposes http://127.0.0.1:47832/status and SSE /stream with Private Network CORS
 * so both http://localhost:5173 and https://*.vercel.app connect seamlessly.
 */

import http from 'node:http';
import { execFile } from 'node:child_process';

const PORT = Number(process.env.PROPIO_BRIDGE_PORT || 47832);
const POLL_MS = 1000;

// Convert Windows FILETIME (100-ns intervals since 1601-01-01) to Unix ms
const FILETIME_EPOCH_DIFF_MS = 11644473600000n;
function filetimeToUnixMs(ftString) {
  try {
    const ft = BigInt(ftString);
    if (ft <= 0n) return 0;
    return Number(ft / 10000n - FILETIME_EPOCH_DIFF_MS);
  } catch {
    return 0;
  }
}

const PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$browsers = @('chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe', 'vivaldi.exe', 'arc.exe')
$result = @{ mic = @(); cam = @() }

function Read-Consent($device) {
  $list = @()
  $base = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\$device\\NonPackaged"
  if (Test-Path $base) {
    Get-ChildItem $base | ForEach-Object {
      $name = $_.PSChildName.ToLower()
      foreach ($b in $browsers) {
        if ($name.EndsWith($b)) {
          $start = $_.GetValue('LastUsedTimeStart')
          $stop  = $_.GetValue('LastUsedTimeStop')
          $list += @{
            browser = $b.Replace('.exe', '')
            active  = ($start -gt 0 -and $stop -eq 0)
            startFt = "$start"
            stopFt  = "$stop"
          }
        }
      }
    }
  }
  return $list
}

$result.mic = Read-Consent 'microphone'
$result.cam = Read-Consent 'webcam'
$result | ConvertTo-Json -Compress -Depth 4
`;

let latestState = {
  ok: true,
  platform: process.platform,
  timestamp: Date.now(),
  micActive: false,
  camActive: false,
  activeBrowsers: [],
  micBrowsers: [],
  camBrowsers: [],
  activeSinceMs: null,
  lastStopMs: null,
  raw: { mic: [], cam: [] },
};

const sseClients = new Set();

function pollRegistry() {
  if (process.platform !== 'win32') {
    latestState = {
      ...latestState,
      ok: false,
      error: 'OS Registry detection requires Windows 10/11.',
      timestamp: Date.now(),
    };
    return;
  }

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_SCRIPT],
    { timeout: 3500, windowsHide: true },
    (err, stdout) => {
      if (err || !stdout) return;
      try {
        const parsed = JSON.parse(stdout.trim());
        const micList = Array.isArray(parsed.mic) ? parsed.mic : parsed.mic ? [parsed.mic] : [];
        const camList = Array.isArray(parsed.cam) ? parsed.cam : parsed.cam ? [parsed.cam] : [];

        const normalize = (arr) =>
          arr.map((item) => ({
            browser: item.browser,
            active: Boolean(item.active),
            startMs: filetimeToUnixMs(item.startFt),
            stopMs: filetimeToUnixMs(item.stopFt),
          }));

        const micNorm = normalize(micList);
        const camNorm = normalize(camList);

        const activeMic = micNorm.filter((x) => x.active);
        const activeCam = camNorm.filter((x) => x.active);

        const micBrowsers = [...new Set(activeMic.map((x) => x.browser))];
        const camBrowsers = [...new Set(activeCam.map((x) => x.browser))];
        const activeBrowsers = [...new Set([...micBrowsers, ...camBrowsers])];

        const allActiveStarts = [...activeMic, ...activeCam]
          .map((x) => x.startMs)
          .filter((ms) => ms > 0);
        const activeSinceMs = allActiveStarts.length > 0 ? Math.min(...allActiveStarts) : null;

        const allStops = [...micNorm, ...camNorm]
          .map((x) => x.stopMs)
          .filter((ms) => ms > 0);
        const lastStopMs = allStops.length > 0 ? Math.max(...allStops) : null;

        latestState = {
          ok: true,
          version: '2.0.0',
          platform: process.platform,
          timestamp: Date.now(),
          micActive: activeMic.length > 0,
          camActive: activeCam.length > 0,
          activeBrowsers,
          micBrowsers,
          camBrowsers,
          activeSinceMs,
          lastStopMs,
          raw: { mic: micNorm, cam: camNorm },
        };

        const payload = `data: ${JSON.stringify(latestState)}\n\n`;
        for (const res of sseClients) {
          res.write(payload);
        }
      } catch {
        // Ignore transient parse errors
      }
    }
  );
}

setInterval(pollRegistry, POLL_MS);
pollRegistry();

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control');
  // Required by Chrome/Edge Private Network Access (PNA) for https://*.vercel.app -> http://127.0.0.1
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

const server = http.createServer((req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (url.pathname === '/status' || url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(latestState));
    return;
  }

  if (url.pathname === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify(latestState)}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('====================================================');
  console.log(' 🎙️  Propio Tracker — Local Auto-Bridge Active!');
  console.log(` 🔗 Listening on http://127.0.0.1:${PORT}`);
  console.log(' 🖥️  Monitoring browser Mic (OPI) & Webcam (VRI)');
  console.log(' 💡 Keep this window minimized while working.');
  console.log('====================================================');
});
