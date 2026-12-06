# Interpreter Tracker — Auto Call Sensor (Microsoft Edge Extension)

## Option 1: Free Local Load in Microsoft Edge (15 Seconds, $0)
1. Download and unzip `propio-edge-extension.zip` (built into `public/propio-edge-extension.zip` on `npm run build`).
2. Open **`edge://extensions`** in Microsoft Edge.
3. Toggle **Developer mode** ON.
4. Click **Load unpacked** and select the unzipped folder.
5. Open your interpreter portal and your **Interpreter Tracker** dashboard — calls now start and stop automatically whenever the portal opens or closes your URL-bar mic/camera stream.

## Option 2: Publish Free ($0) on Microsoft Edge Add-ons Store
1. Deploy your web app so `https://<your-domain>/privacy.html` is live.
2. Run `npm run build` so `dist/propio-edge-extension.zip` is up to date.
3. Register a free developer account at [Microsoft Partner Center — Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge) (`$0`).
4. Upload `dist/propio-edge-extension.zip` and set the Privacy Policy URL to `https://<your-domain>/privacy.html`.
5. Under **Reviewer Notes**, include:
   > *"Single purpose: Observes WebRTC MediaStreamTrack.readyState === 'live' strictly inside supported remote interpreter portal tabs to relay boolean call-active (OPI/VRI) status to the user's open Interpreter Tracker dashboard. Software muting and on-hold silences keep the track open; no audio or video is ever sampled, recorded, or transmitted. `optional_host_permissions` is only requested if the user explicitly clicks '+ Watch as Interpreter Portal' on a custom domain."*
6. Once approved, paste your Edge Add-ons Store URL into `VITE_EDGE_STORE_URL` so colleagues get a 1-click **Get Extension** button inside the app.
