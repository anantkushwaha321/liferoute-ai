# LifeRoute AI

**Real-Time Hospital Bed Availability & AI-Connected Smart Ambulance Routing System**

LifeRoute AI solves the "Golden Hour" emergency delay problem by connecting live hospital bed inventories, AI symptom triage, and smart ambulance dispatch with real-time multi-tab synchronization.

## Features

1. **Patient & Public Portal (`/`)**
   - Live interactive **Leaflet + OpenStreetMap** map & directory of 8 hospitals in Greater Noida / Delhi NCR.
   - Real-time counts for **ICU**, **Ventilator**, **Oxygen**, and **General** beds with color-coded availability badges (Available / Filling Fast / Full) and reserved bed lock indicators.
   - Search, bed-type & specialty filters, and sorting by Distance, Availability, or Golden-Hour Score.
   - **AI Symptom Triage & One-Click SOS** (powered by Gemini API with clinical deterministic fallback) + **Golden-Hour Match Score (0–100)** algorithm (40% Travel Time/Distance, 35% Exact Required Bed Availability with 0-bed disqualification, 25% Specialty Match).

2. **Smart Ambulance Driver & Dispatch Dashboard (`/ambulance`)**
   - Live animated GPS movement along Ambulance -> Patient Pickup -> AI-Selected Hospital with live ETA countdown.
   - **Auto Bed-Locking System**: Automatically reserves 1 bed of the required type upon dispatch (`1 ICU Bed Reserved for AMB-104`).
   - **Dynamic Auto Re-Routing**: Automatically detects if the target hospital's required bed count drops to `0` while en route, triggers a red alert banner, and immediately re-routes to the next best hospital.
   - **Pre-Arrival Vitals Sharing**: Paramedic controls for BP, SpO2, Pulse, and clinical notes synced live to the Hospital Admin screen.

3. **Hospital Admin Control Panel (`/admin`)**
   - Instant `+` / `-` bed inventory controls synced in real time across all dashboards via WebSockets (FastAPI) and `BroadcastChannel`.
   - Incoming ambulance alerts with live pre-arrival vitals, triage summary, **Confirm Bed Lock**, and **Mark Patient Admitted** actions.
   - **AI Surge Forecast Widget**: 2-hour bed occupancy forecast chart based on inflow velocity and current utilization.

4. **One-Click "Run Live Emergency Demo"**
   - Automated end-to-end simulation demonstrating AI triage, dispatch, bed locking, live vitals, sudden bed depletion, and dynamic auto re-routing.

---

## Project Structure

```text
c:\PROJECT-ANANT\
├── backend/
│   ├── main.py              # FastAPI WebSocket + REST + Gemini AI Triage backend
│   └── requirements.txt     # Python dependencies
├── frontend/
│   ├── package.json         # Vite + React + Tailwind + Leaflet + Lucide
│   ├── index.html
│   └── src/
│       ├── components/      # Map, Navbar, PatientPortal, AmbulanceDashboard, HospitalAdmin, SurgeChart
│       ├── data/            # Greater Noida / Delhi NCR hospitals & ambulances seed data
│       ├── services/        # AI Triage, Golden-Hour Scoring, Sync Engine (WS + BroadcastChannel)
│       └── App.tsx
└── README.md
```

---

## Local Setup & Run Commands

### Option 1: Frontend Only (Instant Demo with `BroadcastChannel` Multi-Tab Sync)
```powershell
cd c:\PROJECT-ANANT\frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser. Open multiple tabs (e.g. `/` and `/admin` and `/ambulance`) to test instant cross-tab synchronization.

### Option 2: Full-Stack (FastAPI WebSocket Backend + React Frontend + Gemini AI)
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

> *Prototype for demonstration & triage assistance; not a substitute for certified emergency medical protocols.*
