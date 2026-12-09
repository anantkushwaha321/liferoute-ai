from __future__ import annotations

import json
import math
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

import httpx
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="LifeRoute AI Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BedType = Literal["icu", "ventilator", "oxygen", "general"]
SeverityLevel = Literal["Critical", "Urgent", "Moderate"]

DEFAULT_PATIENT_LOCATION = {"lat": 28.4744, "lng": 77.5040, "label": "Alpha II, Greater Noida"}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def initial_hospitals() -> List[Dict[str, Any]]:
    return [
        {
            "id": "hosp-sharda",
            "name": "Sharda Hospital",
            "area": "Knowledge Park III, Greater Noida",
            "lat": 28.4728,
            "lng": 77.4820,
            "phone": "+91-120-2329700",
            "specialties": ["Trauma", "General", "Cardiac", "Neuro"],
            "beds": {"icu": 1, "ventilator": 2, "oxygen": 8, "general": 14},
            "totalBeds": {"icu": 18, "ventilator": 12, "oxygen": 35, "general": 60},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 4.2,
        },
        {
            "id": "hosp-yatharth",
            "name": "Yatharth Super Speciality Hospital",
            "area": "Omega I, Greater Noida",
            "lat": 28.4622,
            "lng": 77.5152,
            "phone": "+91-120-2345600",
            "specialties": ["Cardiac", "Neuro", "Trauma", "Pediatric"],
            "beds": {"icu": 5, "ventilator": 4, "oxygen": 11, "general": 19},
            "totalBeds": {"icu": 24, "ventilator": 16, "oxygen": 40, "general": 75},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 3.1,
        },
        {
            "id": "hosp-kailash",
            "name": "Kailash Hospital",
            "area": "Knowledge Park I, Greater Noida",
            "lat": 28.4706,
            "lng": 77.5038,
            "phone": "+91-120-2327777",
            "specialties": ["Cardiac", "Trauma", "General"],
            "beds": {"icu": 2, "ventilator": 1, "oxygen": 6, "general": 12},
            "totalBeds": {"icu": 16, "ventilator": 10, "oxygen": 30, "general": 55},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 4.8,
        },
        {
            "id": "hosp-gims",
            "name": "GIMS Medical Sciences",
            "area": "Kasna, Greater Noida",
            "lat": 28.4368,
            "lng": 77.5343,
            "phone": "+91-120-2341738",
            "specialties": ["General", "Trauma", "Pediatric"],
            "beds": {"icu": 4, "ventilator": 3, "oxygen": 14, "general": 26},
            "totalBeds": {"icu": 20, "ventilator": 12, "oxygen": 50, "general": 90},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 2.9,
        },
        {
            "id": "hosp-jaypee",
            "name": "Jaypee Hospital",
            "area": "Sector 128, Noida",
            "lat": 28.5158,
            "lng": 77.3724,
            "phone": "+91-120-4122222",
            "specialties": ["Cardiac", "Neuro", "Trauma", "Pediatric"],
            "beds": {"icu": 6, "ventilator": 5, "oxygen": 15, "general": 22},
            "totalBeds": {"icu": 30, "ventilator": 20, "oxygen": 48, "general": 85},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 3.4,
        },
        {
            "id": "hosp-fortis",
            "name": "Fortis Hospital Noida",
            "area": "Sector 62, Noida",
            "lat": 28.6186,
            "lng": 77.3726,
            "phone": "+91-120-4300222",
            "specialties": ["Cardiac", "Neuro", "Trauma"],
            "beds": {"icu": 4, "ventilator": 4, "oxygen": 9, "general": 16},
            "totalBeds": {"icu": 28, "ventilator": 18, "oxygen": 40, "general": 70},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 5.0,
        },
        {
            "id": "hosp-felix",
            "name": "Felix Hospital",
            "area": "Sector 137, Noida",
            "lat": 28.5082,
            "lng": 77.4095,
            "phone": "+91-120-7184400",
            "specialties": ["General", "Pediatric", "Cardiac"],
            "beds": {"icu": 0, "ventilator": 1, "oxygen": 7, "general": 18},
            "totalBeds": {"icu": 12, "ventilator": 8, "oxygen": 28, "general": 50},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 3.7,
        },
        {
            "id": "hosp-max",
            "name": "Max Super Speciality",
            "area": "Vaishali, Delhi NCR",
            "lat": 28.6416,
            "lng": 77.3338,
            "phone": "+91-120-4188000",
            "specialties": ["Cardiac", "Neuro", "Trauma", "Pediatric"],
            "beds": {"icu": 7, "ventilator": 5, "oxygen": 12, "general": 20},
            "totalBeds": {"icu": 32, "ventilator": 22, "oxygen": 45, "general": 80},
            "lockedBeds": {"icu": 0, "ventilator": 0, "oxygen": 0, "general": 0},
            "inflowRate": 4.1,
        },
    ]


def initial_ambulances() -> List[Dict[str, Any]]:
    return [
        {
            "id": "AMB-104",
            "driverName": "Rakesh Sharma",
            "vehicleType": "ALS Cardiac ICU Unit",
            "lat": 28.4815,
            "lng": 77.4955,
            "status": "Available",
            "phone": "+91-98104-11204",
        },
        {
            "id": "AMB-208",
            "driverName": "Vikram Singh",
            "vehicleType": "ALS Trauma & Neuro Unit",
            "lat": 28.4580,
            "lng": 77.5210,
            "status": "Available",
            "phone": "+91-98104-11208",
        },
        {
            "id": "AMB-312",
            "driverName": "Anil Verma",
            "vehicleType": "BLS Oxygen Support Unit",
            "lat": 28.4995,
            "lng": 77.4320,
            "status": "Available",
            "phone": "+91-98104-11312",
        },
    ]


class StateStore:
    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.hospitals: List[Dict[str, Any]] = initial_hospitals()
        self.ambulances: List[Dict[str, Any]] = initial_ambulances()
        self.active_dispatch: Optional[Dict[str, Any]] = None
        self.events: List[Dict[str, Any]] = [
            {
                "id": "evt-init",
                "timestamp": now_iso(),
                "type": "info",
                "message": "LifeRoute AI command grid initialized across 8 NCR hospitals.",
            }
        ]
        self.selected_admin_hospital_id: str = "hosp-kailash"

    def snapshot(self) -> Dict[str, Any]:
        return {
            "hospitals": self.hospitals,
            "ambulances": self.ambulances,
            "activeDispatch": self.active_dispatch,
            "events": self.events[:25],
            "selectedAdminHospitalId": self.selected_admin_hospital_id,
            "updatedAt": now_iso(),
        }

    def add_event(self, evt_type: str, message: str) -> None:
        self.events.insert(
            0,
            {
                "id": f"evt-{int(datetime.now().timestamp() * 1000)}",
                "timestamp": now_iso(),
                "type": evt_type,
                "message": message,
            },
        )
        self.events = self.events[:30]


store = StateStore()


class ConnectionManager:
    def __init__(self) -> None:
        self.connections: List[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.connections.append(ws)
        await ws.send_json({"type": "STATE_SYNC", "payload": store.snapshot()})

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.connections:
            self.connections.remove(ws)

    async def broadcast_state(self) -> None:
        dead: List[WebSocket] = []
        msg = {"type": "STATE_SYNC", "payload": store.snapshot()}
        for ws in self.connections:
            try:
                await ws.send_json(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


manager = ConnectionManager()


def deterministic_triage(symptoms: str) -> Dict[str, Any]:
    text = symptoms.lower()
    if any(k in text for k in ["chest pain", "cardiac", "heart", "palpitation", "angina", "left arm"]):
        return {
            "severity": "Critical",
            "requiredSpecialty": "Cardiac",
            "requiredBedType": "icu",
            "secondarySupport": "Ventilator standby + Cath-Lab",
            "clinicalSummary": "Suspected acute coronary syndrome / cardiac emergency requiring immediate monitored ICU care.",
            "source": "Clinical Protocol Fallback",
        }
    if any(k in text for k in ["stroke", "paralysis", "seizure", "slurred", "unconscious", "head injury", "neuro"]):
        return {
            "severity": "Critical",
            "requiredSpecialty": "Neuro",
            "requiredBedType": "icu",
            "secondarySupport": "CT Stroke Protocol + Neuro ICU",
            "clinicalSummary": "Acute neurological deficit or head trauma requiring rapid neuroimaging and Neuro ICU.",
            "source": "Clinical Protocol Fallback",
        }
    if any(k in text for k in ["accident", "trauma", "bleeding", "fracture", "crash", "burn"]):
        return {
            "severity": "Critical",
            "requiredSpecialty": "Trauma",
            "requiredBedType": "icu",
            "secondarySupport": "Trauma Bay + Blood Bank",
            "clinicalSummary": "High-impact polytrauma requiring immediate surgical stabilization and ICU bed.",
            "source": "Clinical Protocol Fallback",
        }
    if any(k in text for k in ["ventilator", "not breathing", "respiratory failure", "intubat", "severe hypoxia"]):
        return {
            "severity": "Critical",
            "requiredSpecialty": "General",
            "requiredBedType": "ventilator",
            "secondarySupport": "Mechanical Ventilation + ABG Monitoring",
            "clinicalSummary": "Severe respiratory compromise requiring immediate mechanical ventilator bed.",
            "source": "Clinical Protocol Fallback",
        }
    if any(k in text for k in ["child", "infant", "baby", "pediatric", "toddler"]):
        return {
            "severity": "Urgent",
            "requiredSpecialty": "Pediatric",
            "requiredBedType": "oxygen",
            "secondarySupport": "Pediatric High-Flow Oxygen",
            "clinicalSummary": "Pediatric acute presentation requiring specialized pediatric observation and oxygen support.",
            "source": "Clinical Protocol Fallback",
        }
    if any(k in text for k in ["breath", "spo2", "oxygen", "asthma", "copd", "pneumonia"]):
        return {
            "severity": "Urgent",
            "requiredSpecialty": "General",
            "requiredBedType": "oxygen",
            "secondarySupport": "Supplemental O2 + Pulse Oximetry",
            "clinicalSummary": "Moderate-to-severe hypoxemia requiring immediate Oxygen-equipped bed.",
            "source": "Clinical Protocol Fallback",
        }
    return {
        "severity": "Moderate",
        "requiredSpecialty": "General",
        "requiredBedType": "general",
        "secondarySupport": "ER Triage & Observation",
        "clinicalSummary": "Stable acute presentation suitable for General emergency bed evaluation.",
        "source": "Clinical Protocol Fallback",
    }


async def gemini_triage(symptoms: str) -> Dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return deterministic_triage(symptoms)

    prompt = (
        "You are an emergency medical triage AI. Analyze the patient symptoms and respond ONLY with valid JSON "
        "matching these exact keys:\n"
        '{"severity": "Critical|Urgent|Moderate", '
        '"requiredSpecialty": "Cardiac|Trauma|Neuro|Pediatric|General", '
        '"requiredBedType": "icu|ventilator|oxygen|general", '
        '"secondarySupport": "short string", '
        '"clinicalSummary": "1 concise clinical sentence"}\n'
        f"Patient symptoms: {symptoms}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            if parsed.get("requiredBedType") not in {"icu", "ventilator", "oxygen", "general"}:
                raise ValueError("Invalid bed type")
            parsed["source"] = "Gemini AI Triage"
            return parsed
    except Exception:
        return deterministic_triage(symptoms)


def score_hospitals(
    patient_lat: float,
    patient_lng: float,
    required_bed_type: BedType,
    required_specialty: str,
    exclude_hospital_ids: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    excluded = set(exclude_hospital_ids or [])
    scored: List[Dict[str, Any]] = []
    for hosp in store.hospitals:
        dist_km = haversine_km(patient_lat, patient_lng, hosp["lat"], hosp["lng"])
        eta_mins = max(3, round((dist_km / 32.0) * 60 + 2))
        avail = int(hosp["beds"].get(required_bed_type, 0))
        disqualified = hosp["id"] in excluded or avail <= 0

        if disqualified:
            total_score = 0
            reason = (
                f"Disqualified — 0 {required_bed_type.upper()} beds available"
                if avail <= 0
                else "Excluded due to active reroute"
            )
        else:
            # 40% Distance/Travel Time (0 km -> 40, >= 25 km -> 0)
            dist_score = max(0.0, 1.0 - min(dist_km, 25.0) / 25.0) * 40.0
            # 35% Bed availability (1 bed -> 16, 2 -> 24, 3 -> 29, 4 -> 32, >=5 -> 35)
            avail_ratio = min(avail, 6) / 6.0
            bed_score = (0.35 + 0.65 * avail_ratio) * 35.0
            # 25% Specialty match
            specs = hosp.get("specialties", [])
            if required_specialty in specs:
                spec_score = 25.0
            elif "General" in specs:
                spec_score = 12.0
            else:
                spec_score = 5.0

            total_score = round(dist_score + bed_score + spec_score)
            bed_label = required_bed_type.upper() if required_bed_type in ("icu",) else required_bed_type.title()
            reason = (
                f"Selected {hosp['name']} (Score: {total_score}/100) — "
                f"{dist_km} km away, {avail} {bed_label} bed{'s' if avail != 1 else ''} open, ETA {eta_mins} mins"
            )

        scored.append(
            {
                "hospitalId": hosp["id"],
                "hospitalName": hosp["name"],
                "area": hosp["area"],
                "distanceKm": dist_km,
                "etaMins": eta_mins,
                "availableRequiredBeds": avail,
                "specialtyMatch": required_specialty in hosp.get("specialties", []),
                "score": total_score,
                "disqualified": disqualified,
                "explanation": reason,
            }
        )

    scored.sort(key=lambda x: (not x["disqualified"], x["score"], -x["distanceKm"]), reverse=True)
    return scored


class TriageRequest(BaseModel):
    symptoms: str = Field(..., min_length=2)
    patientLat: float = DEFAULT_PATIENT_LOCATION["lat"]
    patientLng: float = DEFAULT_PATIENT_LOCATION["lng"]


class DispatchRequest(BaseModel):
    symptoms: str
    triage: Dict[str, Any]
    patientLat: float = DEFAULT_PATIENT_LOCATION["lat"]
    patientLng: float = DEFAULT_PATIENT_LOCATION["lng"]
    patientLabel: str = DEFAULT_PATIENT_LOCATION["label"]
    preferredHospitalId: Optional[str] = None


class BedDeltaRequest(BaseModel):
    bedType: BedType
    delta: int


class VitalsRequest(BaseModel):
    bp: str
    spo2: int
    pulse: int
    consciousness: str = "Alert"
    notes: str = ""


class RouteProgressRequest(BaseModel):
    phase: Literal["to_patient", "to_hospital", "arrived"]
    lat: float
    lng: float
    etaSeconds: int


@app.get("/api/health")
async def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/state")
async def get_state() -> Dict[str, Any]:
    return store.snapshot()


@app.post("/api/triage")
async def run_triage(req: TriageRequest) -> Dict[str, Any]:
    triage = await gemini_triage(req.symptoms)
    rankings = score_hospitals(
        req.patientLat,
        req.patientLng,
        triage["requiredBedType"],
        triage["requiredSpecialty"],
    )
    return {"triage": triage, "rankings": rankings}


@app.post("/api/dispatch")
async def create_dispatch(req: DispatchRequest) -> Dict[str, Any]:
    bed_type: BedType = req.triage["requiredBedType"]
    specialty: str = req.triage["requiredSpecialty"]
    rankings = score_hospitals(req.patientLat, req.patientLng, bed_type, specialty)
    eligible = [r for r in rankings if not r["disqualified"]]
    if not eligible:
        raise HTTPException(status_code=409, detail=f"No hospitals have available {bed_type.upper()} beds right now.")

    chosen = next((r for r in eligible if r["hospitalId"] == req.preferredHospitalId), eligible[0])
    target_hosp = next(h for h in store.hospitals if h["id"] == chosen["hospitalId"])

    # Pick nearest available ambulance
    free_ambs = [a for a in store.ambulances if a["status"] == "Available"] or store.ambulances
    amb = min(free_ambs, key=lambda a: haversine_km(a["lat"], a["lng"], req.patientLat, req.patientLng))

    # Release previous lock if any active dispatch existed
    if store.active_dispatch and store.active_dispatch.get("bedLockActive"):
        prev_hosp = next((h for h in store.hospitals if h["id"] == store.active_dispatch["hospitalId"]), None)
        prev_bed = store.active_dispatch["requiredBedType"]
        if prev_hosp:
            prev_hosp["beds"][prev_bed] += 1
            prev_hosp["lockedBeds"][prev_bed] = max(0, prev_hosp["lockedBeds"][prev_bed] - 1)

    # Auto Bed-Locking: reserve 1 bed of required type
    target_hosp["beds"][bed_type] = max(0, target_hosp["beds"][bed_type] - 1)
    target_hosp["lockedBeds"][bed_type] += 1
    amb["status"] = "Dispatched"

    eta_seconds = max(35, chosen["etaMins"] * 60)
    store.active_dispatch = {
        "id": f"DSP-{int(datetime.now().timestamp())}",
        "ambulanceId": amb["id"],
        "driverName": amb["driverName"],
        "vehicleType": amb["vehicleType"],
        "hospitalId": target_hosp["id"],
        "hospitalName": target_hosp["name"],
        "hospitalLat": target_hosp["lat"],
        "hospitalLng": target_hosp["lng"],
        "patientLat": req.patientLat,
        "patientLng": req.patientLng,
        "patientLabel": req.patientLabel,
        "ambulanceLat": amb["lat"],
        "ambulanceLng": amb["lng"],
        "symptoms": req.symptoms,
        "triage": req.triage,
        "requiredBedType": bed_type,
        "matchScore": chosen["score"],
        "matchExplanation": chosen["explanation"],
        "phase": "to_patient",
        "etaSeconds": eta_seconds,
        "bedLockActive": True,
        "bedLockConfirmed": False,
        "rerouteAlert": None,
        "rerouteCount": 0,
        "vitals": {
            "bp": "148/94",
            "spo2": 89,
            "pulse": 116,
            "consciousness": "Anxious / Diaphoretic",
            "notes": "O2 mask 6L/min initiated; 12-lead ECG streaming.",
            "updatedAt": now_iso(),
        },
        "dispatchedAt": now_iso(),
    }
    store.selected_admin_hospital_id = target_hosp["id"]
    store.add_event(
        "dispatch",
        f"{amb['id']} dispatched to {target_hosp['name']} (Score {chosen['score']}/100). 1 {bed_type.upper()} bed auto-locked.",
    )
    await manager.broadcast_state()
    return store.snapshot()


async def perform_auto_reroute(trigger_reason: str) -> Optional[Dict[str, Any]]:
    dispatch = store.active_dispatch
    if not dispatch or dispatch["phase"] == "arrived":
        return None

    old_hosp_id = dispatch["hospitalId"]
    old_hosp_name = dispatch["hospitalName"]
    bed_type: BedType = dispatch["requiredBedType"]
    specialty: str = dispatch["triage"]["requiredSpecialty"]

    # Release lock on old hospital if it was still marked locked (do not exceed total)
    old_hosp = next((h for h in store.hospitals if h["id"] == old_hosp_id), None)
    if old_hosp and dispatch.get("bedLockActive"):
        old_hosp["lockedBeds"][bed_type] = max(0, old_hosp["lockedBeds"][bed_type] - 1)

    rankings = score_hospitals(
        dispatch["ambulanceLat"],
        dispatch["ambulanceLng"],
        bed_type,
        specialty,
        exclude_hospital_ids=[old_hosp_id],
    )
    eligible = [r for r in rankings if not r["disqualified"]]
    if not eligible:
        dispatch["rerouteAlert"] = {
            "id": f"alert-{int(datetime.now().timestamp() * 1000)}",
            "fromHospital": old_hosp_name,
            "toHospital": "NO BED AVAILABLE",
            "reason": f"{trigger_reason}. Critical shortage across all hospitals!",
            "timestamp": now_iso(),
        }
        store.add_event("alert", f"CRITICAL: {old_hosp_name} ran out of {bed_type.upper()} beds and no backup found.")
        return dispatch

    best = eligible[0]
    new_hosp = next(h for h in store.hospitals if h["id"] == best["hospitalId"])
    new_hosp["beds"][bed_type] = max(0, new_hosp["beds"][bed_type] - 1)
    new_hosp["lockedBeds"][bed_type] += 1

    dispatch["hospitalId"] = new_hosp["id"]
    dispatch["hospitalName"] = new_hosp["name"]
    dispatch["hospitalLat"] = new_hosp["lat"]
    dispatch["hospitalLng"] = new_hosp["lng"]
    dispatch["matchScore"] = best["score"]
    dispatch["matchExplanation"] = best["explanation"]
    dispatch["etaSeconds"] = max(45, best["etaMins"] * 60)
    dispatch["bedLockActive"] = True
    dispatch["bedLockConfirmed"] = False
    dispatch["rerouteCount"] = dispatch.get("rerouteCount", 0) + 1
    dispatch["rerouteAlert"] = {
        "id": f"alert-{int(datetime.now().timestamp() * 1000)}",
        "fromHospital": old_hosp_name,
        "toHospital": new_hosp["name"],
        "reason": f"{old_hosp_name} {bed_type.upper()} availability dropped to 0. Auto-rerouted to {new_hosp['name']} (Score {best['score']}/100, {best['availableRequiredBeds']} open).",
        "timestamp": now_iso(),
    }
    store.selected_admin_hospital_id = new_hosp["id"]
    store.add_event(
        "reroute",
        f"AUTO RE-ROUTE: {dispatch['ambulanceId']} diverted from {old_hosp_name} -> {new_hosp['name']} (1 {bed_type.upper()} bed locked).",
    )
    return dispatch


@app.post("/api/hospitals/{hospital_id}/beds")
async def update_hospital_beds(hospital_id: str, req: BedDeltaRequest) -> Dict[str, Any]:
    hosp = next((h for h in store.hospitals if h["id"] == hospital_id), None)
    if not hosp:
        raise HTTPException(status_code=404, detail="Hospital not found")

    current = hosp["beds"][req.bedType]
    max_cap = hosp["totalBeds"][req.bedType]
    updated = max(0, min(max_cap, current + req.delta))
    hosp["beds"][req.bedType] = updated

    store.add_event(
        "bed",
        f"{hosp['name']} {req.bedType.upper()} beds updated to {updated}.",
    )

    # Dynamic Auto Re-Routing trigger:
    # If an active ambulance is targeting this hospital for this bed type and available beds drop to 0!
    dispatch = store.active_dispatch
    if (
        dispatch
        and dispatch["hospitalId"] == hospital_id
        and dispatch["requiredBedType"] == req.bedType
        and updated == 0
        and req.delta < 0
        and dispatch["phase"] != "arrived"
    ):
        await perform_auto_reroute(f"{hosp['name']} exhausted remaining {req.bedType.upper()} capacity")

    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/ambulance/vitals")
async def update_vitals(req: VitalsRequest) -> Dict[str, Any]:
    if not store.active_dispatch:
        raise HTTPException(status_code=400, detail="No active dispatch")
    store.active_dispatch["vitals"] = {
        "bp": req.bp,
        "spo2": req.spo2,
        "pulse": req.pulse,
        "consciousness": req.consciousness,
        "notes": req.notes,
        "updatedAt": now_iso(),
    }
    store.add_event(
        "vitals",
        f"{store.active_dispatch['ambulanceId']} streamed vitals: BP {req.bp}, SpO2 {req.spo2}%, HR {req.pulse} bpm.",
    )
    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/ambulance/progress")
async def update_progress(req: RouteProgressRequest) -> Dict[str, Any]:
    if not store.active_dispatch:
        raise HTTPException(status_code=400, detail="No active dispatch")
    store.active_dispatch["phase"] = req.phase
    store.active_dispatch["ambulanceLat"] = req.lat
    store.active_dispatch["ambulanceLng"] = req.lng
    store.active_dispatch["etaSeconds"] = req.etaSeconds
    for amb in store.ambulances:
        if amb["id"] == store.active_dispatch["ambulanceId"]:
            amb["lat"] = req.lat
            amb["lng"] = req.lng
    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/ambulance/simulate-exhaustion")
async def simulate_exhaustion() -> Dict[str, Any]:
    dispatch = store.active_dispatch
    if not dispatch:
        raise HTTPException(status_code=400, detail="No active dispatch")
    hosp = next((h for h in store.hospitals if h["id"] == dispatch["hospitalId"]), None)
    if hosp:
        hosp["beds"][dispatch["requiredBedType"]] = 0
    await perform_auto_reroute("Sudden trauma inflow exhausted target hospital capacity")
    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/admin/confirm-lock")
async def confirm_lock() -> Dict[str, Any]:
    if not store.active_dispatch:
        raise HTTPException(status_code=400, detail="No active dispatch")
    store.active_dispatch["bedLockConfirmed"] = True
    store.add_event(
        "admin",
        f"{store.active_dispatch['hospitalName']} Trauma Desk confirmed {store.active_dispatch['requiredBedType'].upper()} bed lock for {store.active_dispatch['ambulanceId']}.",
    )
    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/admin/admit")
async def admit_patient() -> Dict[str, Any]:
    dispatch = store.active_dispatch
    if not dispatch:
        raise HTTPException(status_code=400, detail="No active dispatch")
    hosp = next((h for h in store.hospitals if h["id"] == dispatch["hospitalId"]), None)
    bed_type = dispatch["requiredBedType"]
    if hosp and dispatch.get("bedLockActive"):
        hosp["lockedBeds"][bed_type] = max(0, hosp["lockedBeds"][bed_type] - 1)
    for amb in store.ambulances:
        if amb["id"] == dispatch["ambulanceId"]:
            amb["status"] = "Available"
    store.add_event(
        "admit",
        f"Patient admitted to {dispatch['hospitalName']} ({bed_type.upper()}). {dispatch['ambulanceId']} cleared for duty.",
    )
    store.active_dispatch = None
    await manager.broadcast_state()
    return store.snapshot()


@app.post("/api/reset")
async def reset_all() -> Dict[str, Any]:
    store.reset()
    await manager.broadcast_state()
    return store.snapshot()


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await manager.connect(ws)
    try:
        while True:
            raw = await ws.receive_text()
            # Clients can push full state updates or ping
            try:
                msg = json.loads(raw)
                if msg.get("type") == "STATE_PUSH" and isinstance(msg.get("payload"), dict):
                    payload = msg["payload"]
                    if "hospitals" in payload:
                        store.hospitals = payload["hospitals"]
                    if "ambulances" in payload:
                        store.ambulances = payload["ambulances"]
                    if "activeDispatch" in payload:
                        store.active_dispatch = payload["activeDispatch"]
                    if "events" in payload:
                        store.events = payload["events"]
                    if "selectedAdminHospitalId" in payload:
                        store.selected_admin_hospital_id = payload["selectedAdminHospitalId"]
                    await manager.broadcast_state()
            except Exception:
                pass
    except WebSocketDisconnect:
        manager.disconnect(ws)
