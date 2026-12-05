# Propio Tracker — Offline-First Call & Earnings Analytics Web App

A real-time call timer and financial analytics Single-Page Application (SPA) built for remote bilingual interpreters to eliminate portal latency, compute live fractional per-minute earnings during active calls, and track daily and biweekly pay-cycle targets without losing data during network drops.

## Key Features

- **Real-Time Call Timer Engine (`CallTracker`):** One-click start/stop call tracking with live elapsed seconds and instant per-minute fractional earnings calculation.
- **Earnings & Pay-Cycle Dashboard (`Dashboard`, `DayLevelProgress`):** Tracks daily earnings, initial balance adjustments, configurable per-minute rates, and progress toward biweekly pay-cycle targets (`utils/dateUtils.js`).
- **Custom Financial Goals (`GoalList`, `AddGoalForm`):** Create and monitor personal income/savings milestones directly against live session earnings.
- **Personal Stats & Anonymous Leaderboard (`MyStats`, `Leaderboard`, `NicknameModal`):** Visualizes historical productivity metrics and optional nickname-based peer leaderboards.
- **Dual-Tier Offline-First Persistence:** Saves state immediately to browser `localStorage` and synchronizes cleanly with **Firebase Firestore** using automatic **Firebase Anonymous Auth** (`src/firebase.js`), ensuring zero data loss across intermittent connections.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 7, React Router 7 |
| UI & Icons | CSS3, Native SVG Visualizations, Lucide React |
| Cloud & Auth | Firebase 12 (Cloud Firestore, Anonymous Auth) |
| Deployment | Vercel (`vercel.json`) |

## Getting Started

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/DanieljVilema/Propio-Tracker.git
cd Propio-Tracker
npm install
```

### 2. Configure Firebase Environment Variables

Copy `.env.example` to `.env` and fill in your Firebase Web App credentials from **Firebase Console → Project Settings → Your Apps**:

```env
VITE_FIREBASE_API_KEY=your_api_key_here
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

### 3. Run Locally or Build for Production

```bash
npm run dev      # Start Vite development server
npm run build    # Build production bundle
npm run lint     # Run ESLint checks
npm run preview  # Preview production build locally
```

## Project Structure

```text
Propio-Tracker/
├── .env.example                 # Required Firebase environment variables
├── index.html                   # SPA HTML entry point
├── package.json                 # Dependencies and Vite scripts
├── vercel.json                  # Vercel SPA rewrite configuration
├── vite.config.js               # Vite build configuration
└── src/
    ├── App.jsx                  # Root state machine, LocalStorage + Firestore sync, routing
    ├── firebase.js              # Firebase initialization & anonymous auth setup
    ├── main.jsx                 # React DOM entry point
    ├── components/
    │   ├── AddGoalForm.jsx      # Custom financial goal creation form
    │   ├── CallTracker.jsx      # Live call timer & real-time earnings counter
    │   ├── Dashboard.jsx        # Daily & pay-cycle summary overview
    │   ├── DayLevelProgress.jsx # Daily/biweekly target progress indicators
    │   ├── GoalList.jsx         # Active goal tracking list
    │   ├── Leaderboard.jsx      # Optional anonymous peer leaderboard
    │   ├── MyStats.jsx          # Personal call & earnings analytics
    │   └── NicknameModal.jsx    # Display nickname configuration modal
    └── utils/
        └── dateUtils.js         # Biweekly pay-cycle and ISO date helpers
```