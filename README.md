# Propio Tracker

A real-time shift tracker, paycheck pace simulator, and goal runway dashboard built for OPI/VRI medical and remote interpreters.

## Core Features

1. **01 · Live Shift & Portal Sync**
   - 1-click **OPI / VRI** live call timer with fractional-cent precision and split-rate **Temporary Rate Windows** (e.g., `+15m` / `+30m` surge extensions).
   - **Sync with Propio Portal:** Enter your Propio portal cycle balance and today's worked hours cleanly without overwriting past or today's shift math.
   - **Always-on-Top Floating Buddy:** Pop-out Document Picture-in-Picture mini HUD (`OPI/VRI` controls, `TODAY LEFT`, and `On target` / `$X short` / `+$X over` projection).

2. **02 · Paycheck Pace Planner**
   - Supports **14-Day** cycles, **Monthly (2 Cycles)** (`Cycle 1 + Cycle 2`), and any custom **14-day pay schedule start date**.
   - **Calculate Daily Target (Auto-Fit):** Computes the exact `Xh Ym/day` shift length needed across your selected workdays to hit your target paycheck without manual slider guesswork.

3. **03 · What Your Paycheck Funds**
   - Breaks your target paycheck into **Bills**, **Savings**, **Personal**, and **Rewards** bars showing real earned progress and projected unlock dates.

4. **League Tab**
   - Optional Google Sign-In + Firebase Firestore sync for multi-device backup and invite-code friend leaderboards.

5. **Hands-Free Call Detection (Microsoft Edge Auto-Sensor)**
   - Optional `$0` Manifest V3 extension (`extension/`) that hooks WebRTC `RTCPeerConnection` and `MediaStreamTrack.readyState === 'live'` (the exact signal behind Propio's URL-bar mic/camera indicator) — resilient to portal UI changes, muting, and long silent holds.

---

## Local Development

```bash
npm install
npm run dev
```

Build both the web app and `public/propio-edge-extension.zip`:

```bash
npm run lint
npm run build
```

## Environment Variables

Copy `.env.example` to `.env` for optional Firebase Google Sign-In / League sync and optional Microsoft Edge Store listing URL:

- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- `VITE_EDGE_STORE_URL` *(optional)*: Link shown in the **Hands-Free Setup** modal once published to Microsoft Edge Add-ons.

## Publishing the Edge Extension ($0)

See [extension/PUBLISH_EDGE_STORE.md](extension/PUBLISH_EDGE_STORE.md) for 1-click Edge sideload instructions and Microsoft Partner Center ($0 developer registration) submission steps. Use `https://<your-deployed-domain>/privacy.html` as the Privacy Policy URL.
