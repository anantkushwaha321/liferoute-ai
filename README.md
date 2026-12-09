# LifeRoute AI

**Real-Time Hospital Bed Availability & AI-Connected Smart Ambulance Routing System**

LifeRoute AI solves the "Golden Hour" emergency delay problem by connecting live hospital bed inventories, AI symptom triage, concurrent multi-ambulance fleet dispatch, and dynamic roadblock/bed-exhaustion re-routing with real-time synchronization.

---

## Key Features

1. **Patient & Public Portal (`/`)**
   - Live interactive **Leaflet + OpenStreetMap** map & directory of 8 hospitals across Greater Noida / Delhi NCR with custom branding and dark clinical command panels paired with a crisp light map.
   - **Browser Live GPS Geolocation** + Nominatim neighborhood lookup (`My GPS`), sector presets, and interactive click-to-move pickup pins.
   - **AI Symptom Triage & Golden-Hour Scoring (0–100)** with preset emergency chips + **`Other / Custom`** symptom entry, **`Extreme Risk • Stabilize Nearest First`** pit-stop toggle, **`One-Click SOS` / `Parallel SOS`**, and **`Mass Casualty: Dispatch 2 Units Simultaneously`**.
   - **Web Audio Dispatch & Siren Alerts** with instant mute/unmute toggle in the navigation bar.

2. **Multi-Ambulance Driver & CAD Dispatch Dashboard (`/ambulance`)**
   - **Concurrent Multi-Ambulance Dispatch**: Run multiple active ambulances (`AMB-104`, `AMB-208`, `AMB-312`) simultaneously with independent **OSRM road-following routes**, live ETA countdowns, and fleet case switching.
   - **Dynamic Roadblock / Traffic Jam Re-Routing**: Click **`Mark Roadblock`** anywhere on the map (or **`Report Roadblock / Traffic Jam`** in CAD controls) to drop a hazard zone — automatically calculates a jam-free alternate OSRM corridor or switches to a faster hospital.
   - **Stabilize-First Two-Stage Protocol**: Routes critical unstable cases to the physically closest hospital for emergency stabilization first, then auto-transfers to the #1 specialty center.
   - **Automatic Breakdown & Backup EMS Handover**: Mobilizes the nearest standby unit (or reserve mutual-aid unit) seamlessly if an active ambulance breaks down mid-transit.
   - **Dynamic Bed-Exhaustion Re-Routing**: Automatically diverts to the next highest-scoring hospital and swaps bed locks if the destination's required bed count hits `0`.

3. **Hospital Admin Control Panel (`/admin`)**
   - Real-time `+` / `-` bed inventory controls synced across all dashboards via WebSockets (FastAPI) and `BroadcastChannel`.
   - Multi-unit incoming ambulance alerts, live pre-arrival vitals, roadblock/stabilization indicators, **Confirm Bed Lock**, and per-unit **Mark Patient Admitted**.
   - **AI Surge Forecast Widget**: 2-hour bed occupancy forecast chart.

4. **One-Click "Live Demo"**
   - End-to-end automated simulation showcasing AI triage, bed locking, pre-arrival vitals, sudden bed depletion, and dynamic auto re-routing.

---

## Project Structure

```text
c:\PROJECT-ANANT\
├── Start-LifeRoute-AI.bat   # One-click Windows quick-start launcher
├── backend/
│   ├── main.py              # FastAPI WebSocket + REST + Gemini AI Triage backend
│   └── requirements.txt     # Python dependencies
├── frontend/
│   ├── public/liferoute-logo.png
│   ├── package.json         # Vite + React + Tailwind + Leaflet + Lucide
│   ├── index.html
│   └── src/
│       ├── components/      # Map, Navbar, PatientPortal, AmbulanceDashboard, HospitalAdmin, SurgeChart
│       ├── data/            # Greater Noida / Delhi NCR hospitals & ambulances seed data
│       ├── services/        # AI Triage, Golden-Hour Scoring, OSRM Routing & Detours, Sound Engine
│       └── App.tsx
└── README.md
```

---

## Quick Start & Run Commands

### Easiest: One-Click Quick Start (Windows)
Double-click **`Start-LifeRoute-AI.bat`** in the project root.
It automatically installs `frontend/node_modules` if needed, starts the optional FastAPI backend if Python + `uvicorn` are available (otherwise runs cleanly in Standalone Live Mode), launches Vite on port `5173`, and opens `http://127.0.0.1:5173/` in your browser.

### Manual Option 1: Frontend Only (Standalone Live Sync)
```powershell
cd c:\PROJECT-ANANT\frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173/` in your browser.

### Manual Option 2: Full-Stack (FastAPI Backend + Frontend)
**Terminal 1 — Backend:**
```powershell
cd c:\PROJECT-ANANT\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Optional: set Gemini API key (if omitted, built-in clinical triage fallback runs automatically)
$env:GEMINI_API_KEY="your-gemini-api-key"
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend:**
```powershell
cd c:\PROJECT-ANANT\frontend
npm install
npm run dev
```

---

*Made by Anant For You — Prototype for demonstration & triage assistance; not a substitute for certified emergency medical protocols.*
