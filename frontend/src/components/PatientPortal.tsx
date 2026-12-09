import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ambulance,
  Baby,
  Brain,
  CheckCircle2,
  Clock,
  Edit3,
  HeartPulse,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Sparkles,
  Wind,
} from 'lucide-react';
import { useLifeRoute } from '../context/LifeRouteContext';
import { DEFAULT_PATIENT_LOCATION, EMERGENCY_PRESETS } from '../data/seedData';
import {
  formatBedLabel,
  haversineKm,
  scoreHospitals,
} from '../services/aiEngine';
import { BedType, HospitalScore, Specialty, TriageResult } from '../types';
import { LiveMap } from './LiveMap';

const PICKUP_ZONES = [
  DEFAULT_PATIENT_LOCATION,
  { lat: 28.4665, lng: 77.5105, label: 'Pari Chowk, Greater Noida' },
  { lat: 28.4745, lng: 77.4840, label: 'Knowledge Park III, Greater Noida' },
  { lat: 28.5065, lng: 77.4125, label: 'Sector 137, Noida Expressway' },
];

const EXTRA_NCR_ZONES: { keywords: string[]; lat: number; lng: number }[] = [
  { keywords: ['beta'], lat: 28.4852, lng: 77.5162 },
  { keywords: ['gamma'], lat: 28.4888, lng: 77.5015 },
  { keywords: ['delta'], lat: 28.4975, lng: 77.5235 },
  { keywords: ['omega'], lat: 28.4628, lng: 77.5150 },
  { keywords: ['kasna'], lat: 28.4365, lng: 77.5340 },
  { keywords: ['surajpur'], lat: 28.5130, lng: 77.4875 },
  { keywords: ['sector 62', 'sec 62'], lat: 28.6195, lng: 77.3720 },
  { keywords: ['sector 128', 'sec 128'], lat: 28.5155, lng: 77.3730 },
  { keywords: ['sector 18', 'sec 18'], lat: 28.5708, lng: 77.3261 },
  { keywords: ['vaishali'], lat: 28.6420, lng: 77.3340 },
];

const PRESET_ICONS: Record<string, React.ReactNode> = {
  cardiac: <HeartPulse className="h-3 w-3 text-rose-400" />,
  trauma: <AlertTriangle className="h-3 w-3 text-amber-400" />,
  stroke: <Brain className="h-3 w-3 text-violet-400" />,
  respiratory: <Wind className="h-3 w-3 text-sky-400" />,
  pediatric: <Baby className="h-3 w-3 text-emerald-400" />,
};

const ScoreRing: React.FC<{ score: number }> = ({ score }) => {
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;

  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
      <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={radius} fill="none" stroke="#1E293B" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="#34D399"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="font-mono-data absolute text-[11px] font-extrabold text-white">
        {score}
      </div>
    </div>
  );
};

function bedBadgeStyle(count: number): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  if (count >= 3) {
    return {
      bg: 'bg-emerald-500/10',
      text: 'text-emerald-400',
      border: 'border-emerald-500/25',
      dot: 'bg-emerald-400',
    };
  }
  if (count >= 1) {
    return {
      bg: 'bg-amber-500/10',
      text: 'text-amber-300',
      border: 'border-amber-500/25',
      dot: 'bg-amber-400',
    };
  }
  return {
    bg: 'bg-rose-500/10',
    text: 'text-rose-400',
    border: 'border-rose-500/25',
    dot: 'bg-rose-500',
  };
}

export const PatientPortal: React.FC = () => {
  const {
    state,
    runTriage,
    dispatchAmbulance,
    focusDispatch,
    triggerRoadblockReroute,
    clearRoadblocks,
  } = useLifeRoute();

  const activeDispatches =
    state.activeDispatches ?? (state.activeDispatch ? [state.activeDispatch] : []);
  const freeAmbulances = state.ambulances.filter((a) => a.status === 'Available');
  const nextFreeAmb = freeAmbulances[0] ?? null;

  const [patientLoc, setPatientLoc] = useState(DEFAULT_PATIENT_LOCATION);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');
  const [customLocOpen, setCustomLocOpen] = useState(false);
  const [customLocText, setCustomLocText] = useState('');
  const [symptoms, setSymptoms] = useState(EMERGENCY_PRESETS[0].symptoms);
  const symptomInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [triage, setTriage] = useState<TriageResult | null>(null);
  const [rankings, setRankings] = useState<HospitalScore[] | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [stabilizeFirst, setStabilizeFirst] = useState(false);

  const requestLiveGPS = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('denied');
      return;
    }
    setGpsStatus('requesting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 10000) / 10000;
        const lng = Math.round(pos.coords.longitude * 10000) / 10000;
        const fallbackLabel = `Live GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
        setCustomLocOpen(false);
        setPatientLoc({ lat, lng, label: fallbackLabel });
        setGpsStatus('granted');

        // Optional reverse-geocode to show readable neighborhood name
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2500);
        fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
          { signal: controller.signal }
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            window.clearTimeout(timer);
            const addr = data?.address;
            const area =
              addr?.suburb ||
              addr?.neighbourhood ||
              addr?.city_district ||
              addr?.town ||
              addr?.city;
            const city = addr?.city || addr?.state_district || addr?.state;
            if (area) {
              const pretty = city && city !== area ? `${area}, ${city}` : area;
              setPatientLoc((prev) =>
                prev.lat === lat && prev.lng === lng
                  ? { lat, lng, label: `Live GPS • ${pretty}` }
                  : prev
              );
            }
          })
          .catch(() => {
            window.clearTimeout(timer);
          });
      },
      () => {
        setGpsStatus('denied');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  // Automatically request browser GPS permission when the patient opens the site
  useEffect(() => {
    requestLiveGPS();
  }, [requestLiveGPS]);

  const [searchQuery, setSearchQuery] = useState('');
  const [bedFilter, setBedFilter] = useState<'all' | BedType>('all');
  const [specialtyFilter, setSpecialtyFilter] = useState<'all' | Specialty>('all');
  const [sortBy, setSortBy] = useState<'score' | 'distance' | 'availability'>('distance');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  const liveRankings = useMemo(() => {
    if (!triage) return null;
    return scoreHospitals(
      state.hospitals,
      patientLoc.lat,
      patientLoc.lng,
      triage.requiredBedType,
      triage.requiredSpecialty
    );
  }, [patientLoc.lat, patientLoc.lng, state.hospitals, triage]);

  const effectiveRankings = liveRankings ?? rankings;
  const topRecommendation = effectiveRankings?.find((r) => !r.disqualified) ?? null;

  const handleAnalyze = async (customSymptoms?: string) => {
    const query = (customSymptoms ?? symptoms).trim();
    if (!query) return;
    setAnalyzing(true);
    setDispatchError(null);
    try {
      const res = await runTriage(query, patientLoc.lat, patientLoc.lng);
      setTriage(res.triage);
      setRankings(res.rankings);
      setSortBy('score');
      if (res.triage.requiredBedType) {
        setBedFilter(res.triage.requiredBedType);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOneClickSOS = async () => {
    setDispatchError(null);
    setAnalyzing(true);
    try {
      const activeTriage =
        triage ?? (await runTriage(symptoms, patientLoc.lat, patientLoc.lng)).triage;
      if (!triage) setTriage(activeTriage);
      const created = dispatchAmbulance({
        symptoms,
        triage: activeTriage,
        patientLat: patientLoc.lat,
        patientLng: patientLoc.lng,
        patientLabel: patientLoc.label,
        stabilizeFirst,
      });
      if (!created) {
        setDispatchError(
          freeAmbulances.length === 0
            ? 'All fleet ambulances are currently deployed. Admit an arrived patient or Reset to free units.'
            : `No hospitals currently have open ${formatBedLabel(activeTriage.requiredBedType)} beds.`
        );
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const filteredHospitals = useMemo(() => {
    const activeBedKey: BedType = bedFilter === 'all' ? 'icu' : bedFilter;
    return state.hospitals
      .map((h) => {
        const distanceKm = haversineKm(patientLoc.lat, patientLoc.lng, h.lat, h.lng);
        const etaMins = Math.max(3, Math.round((distanceKm / 30) * 60 + 2));
        const scoreEntry = effectiveRankings?.find((r) => r.hospitalId === h.id);
        return {
          hospital: h,
          distanceKm,
          etaMins,
          scoreEntry,
          relevantBeds:
            bedFilter === 'all'
              ? h.beds.icu + h.beds.ventilator + h.beds.oxygen + h.beds.general
              : h.beds[activeBedKey],
        };
      })
      .filter(({ hospital }) => {
        const matchesSearch =
          hospital.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          hospital.area.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesSpec =
          specialtyFilter === 'all' || hospital.specialties.includes(specialtyFilter);
        const matchesBed = bedFilter === 'all' || hospital.beds[bedFilter] > 0;
        return matchesSearch && matchesSpec && matchesBed;
      })
      .sort((a, b) => {
        if (sortBy === 'score' && a.scoreEntry && b.scoreEntry) {
          if (a.scoreEntry.disqualified !== b.scoreEntry.disqualified) {
            return a.scoreEntry.disqualified ? 1 : -1;
          }
          return b.scoreEntry.score - a.scoreEntry.score;
        }
        if (sortBy === 'availability') {
          return b.relevantBeds - a.relevantBeds;
        }
        return a.distanceKm - b.distanceKm;
      });
  }, [
    bedFilter,
    effectiveRankings,
    patientLoc.lat,
    patientLoc.lng,
    searchQuery,
    sortBy,
    specialtyFilter,
    state.hospitals,
  ]);

  const totals = state.hospitals.reduce(
    (acc, h) => ({
      icu: acc.icu + h.beds.icu,
      vent: acc.vent + h.beds.ventilator,
      o2: acc.o2 + h.beds.oxygen,
      gen: acc.gen + h.beds.general,
    }),
    { icu: 0, vent: 0, o2: 0, gen: 0 }
  );

  return (
    <div className="flex flex-col bg-[#0A0E17] lg:h-[calc(100vh-56px)] lg:flex-row lg:overflow-hidden">
      {/* LEFT DETAILS PANEL: Sleek Obsidian Black */}
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-800 bg-[#0A0E17] text-slate-100 lg:h-full lg:w-[420px] lg:border-b-0 lg:border-r">
        {/* Compact 4-Stat Summary Strip */}
        <div className="grid grid-cols-4 divide-x divide-slate-800 border-b border-slate-800 bg-[#111827]">
          {[
            { label: 'ICU', val: totals.icu, color: 'text-rose-400', top: 'border-t-rose-500' },
            { label: 'Vent', val: totals.vent, color: 'text-amber-300', top: 'border-t-amber-400' },
            { label: 'O2', val: totals.o2, color: 'text-sky-400', top: 'border-t-sky-400' },
            { label: 'General', val: totals.gen, color: 'text-emerald-400', top: 'border-t-emerald-400' },
          ].map((stat) => (
            <div key={stat.label} className={`border-t-2 ${stat.top} px-3 py-2.5 text-center`}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {stat.label}
              </div>
              <div className={`font-mono-data tabular-nums text-lg font-extrabold ${stat.color}`}>
                {stat.val}
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Triage + Hospital Directory */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {/* AI Symptom Triage & One-Click SOS Card */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-sm font-bold text-white">
                AI Symptom Triage &amp; SOS
              </h1>
              <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                <Sparkles className="h-3 w-3" />
                Golden-Hour AI
              </span>
            </div>

            {/* Pickup Selector + Live GPS Button */}
            <div className="mt-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <select
                    value={
                      customLocOpen
                        ? '__other__'
                        : PICKUP_ZONES.some((z) => z.label === patientLoc.label)
                        ? patientLoc.label
                        : 'custom'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__other__') {
                        setCustomLocOpen(true);
                        return;
                      }
                      setCustomLocOpen(false);
                      const found = PICKUP_ZONES.find((z) => z.label === val);
                      if (found) setPatientLoc(found);
                    }}
                    className="w-full truncate bg-transparent text-xs font-medium text-white outline-none [&>option]:bg-slate-900 [&>option]:text-white"
                  >
                    {PICKUP_ZONES.map((z) => (
                      <option key={z.label} value={z.label}>
                        {z.label}
                      </option>
                    ))}
                    {!PICKUP_ZONES.some((z) => z.label === patientLoc.label) && !customLocOpen && (
                      <option value="custom">{patientLoc.label}</option>
                    )}
                    <option value="__other__">Other (Custom Area / Click Map)...</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={requestLiveGPS}
                  title="Use my current browser GPS location"
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                    gpsStatus === 'granted'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-[#090D16] text-sky-400 hover:border-sky-500/50 hover:bg-slate-800'
                  }`}
                >
                  {gpsStatus === 'requesting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5" />
                  )}
                  My GPS
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px]">
                <span
                  className={
                    gpsStatus === 'granted'
                      ? 'text-emerald-400'
                      : gpsStatus === 'requesting'
                      ? 'text-sky-400'
                      : 'text-slate-400'
                  }
                >
                  {gpsStatus === 'granted'
                    ? '● Live GPS locked — ambulance routes directly to you'
                    : gpsStatus === 'requesting'
                    ? '● Requesting browser GPS location...'
                    : gpsStatus === 'denied'
                    ? '● GPS access blocked/unavailable — using selected sector or map pin'
                    : '● Select area, click map, or allow GPS'}
                </span>
                {haversineKm(
                  patientLoc.lat,
                  patientLoc.lng,
                  DEFAULT_PATIENT_LOCATION.lat,
                  DEFAULT_PATIENT_LOCATION.lng
                ) > 60 && (
                  <button
                    type="button"
                    onClick={() => setPatientLoc(DEFAULT_PATIENT_LOCATION)}
                    className="font-semibold text-sky-400 hover:underline"
                  >
                    NCR Demo Pin
                  </button>
                )}
              </div>

              {customLocOpen && (
                <div className="animate-enter flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customLocText}
                    onChange={(e) => setCustomLocText(e.target.value)}
                    placeholder="Type area (e.g. Beta II, Sector 62) or click map"
                    className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const label = customLocText.trim();
                      if (!label) return;
                      const lower = label.toLowerCase();
                      const match = EXTRA_NCR_ZONES.find((z) =>
                        z.keywords.some((kw) => lower.includes(kw))
                      );
                      setPatientLoc({
                        lat: match ? match.lat : patientLoc.lat,
                        lng: match ? match.lng : patientLoc.lng,
                        label,
                      });
                      setCustomLocOpen(false);
                    }}
                    className="rounded-lg bg-[#0284C7] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                  >
                    Set
                  </button>
                </div>
              )}
            </div>

            {/* High-Contrast Clickable Symptom Chips + Other */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {EMERGENCY_PRESETS.map((preset) => {
                const active = symptoms === preset.symptoms;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSymptoms(preset.symptoms);
                      handleAnalyze(preset.symptoms);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-white bg-white text-slate-950'
                        : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-slate-500 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {!active && PRESET_ICONS[preset.id]}
                    {preset.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setSymptoms('');
                  setTriage(null);
                  setRankings(null);
                  window.setTimeout(() => symptomInputRef.current?.focus(), 0);
                }}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                  !EMERGENCY_PRESETS.some((p) => p.symptoms === symptoms)
                    ? 'border-white bg-white text-slate-950'
                    : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-slate-500 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Edit3 className="h-3 w-3" />
                Other / Custom
              </button>
            </div>

            <textarea
              ref={symptomInputRef}
              rows={2}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="Describe custom symptoms, age & urgency (e.g., High fever, burns, snake bite, allergic reaction)..."
              className="mt-2.5 w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none transition focus:border-sky-400"
            />

            <button
              type="button"
              onClick={() => setStabilizeFirst((prev) => !prev)}
              aria-pressed={stabilizeFirst}
              className={`mt-2 flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition ${
                stabilizeFirst
                  ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100'
                  : 'border-slate-800 bg-[#090D16] text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <AlertCircle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    stabilizeFirst ? 'text-cyan-300' : 'text-slate-400'
                  }`}
                />
                <span>
                  Extreme Risk • Stabilize Nearest First
                  <span className="block text-[10px] font-normal text-slate-400">
                    Pit-stop at closest ER to stabilize, then transfer to #1 specialty hospital
                  </span>
                </span>
              </span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  stabilizeFirst
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {stabilizeFirst ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={analyzing || !symptoms.trim()}
                onClick={() => handleAnalyze()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 active:scale-95 disabled:opacity-50"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                )}
                {analyzing ? 'Scoring...' : 'Analyze & Score'}
              </button>

              <button
                type="button"
                disabled={analyzing || !symptoms.trim()}
                onClick={handleOneClickSOS}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-red-700 active:scale-95 disabled:opacity-50"
              >
                <Ambulance className="h-3.5 w-3.5" />
                {activeDispatches.length > 0 && nextFreeAmb
                  ? `Parallel SOS (+${nextFreeAmb.id})`
                  : 'One-Click SOS'}
              </button>
            </div>

            {freeAmbulances.length >= 2 && (
              <button
                type="button"
                disabled={analyzing}
                onClick={async () => {
                  setDispatchError(null);
                  setAnalyzing(true);
                  try {
                    const p1 = EMERGENCY_PRESETS[0];
                    const p2 = EMERGENCY_PRESETS[1];
                    const res1 = await runTriage(p1.symptoms, patientLoc.lat, patientLoc.lng);
                    const res2 = await runTriage(
                      p2.symptoms,
                      patientLoc.lat + 0.018,
                      patientLoc.lng - 0.016
                    );
                    dispatchAmbulance({
                      symptoms: p1.symptoms,
                      triage: res1.triage,
                      patientLat: patientLoc.lat,
                      patientLng: patientLoc.lng,
                      patientLabel: patientLoc.label,
                      stabilizeFirst,
                    });
                    dispatchAmbulance({
                      symptoms: p2.symptoms,
                      triage: res2.triage,
                      patientLat: Math.round((patientLoc.lat + 0.018) * 10000) / 10000,
                      patientLng: Math.round((patientLoc.lng - 0.016) * 10000) / 10000,
                      patientLabel: patientLoc.label.includes('Greater Noida')
                        ? 'Yamuna Expressway Trauma Zone'
                        : 'Nearby Highway Trauma Zone',
                      stabilizeFirst: false,
                    });
                  } finally {
                    setAnalyzing(false);
                  }
                }}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-purple-200 transition hover:bg-purple-600 hover:text-white active:scale-95 disabled:opacity-50"
              >
                <Ambulance className="h-3.5 w-3.5" />
                Mass Casualty: Dispatch 2 Units Simultaneously
              </button>
            )}

            {dispatchError && (
              <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-2 text-xs font-medium text-rose-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {dispatchError}
              </div>
            )}

            {/* AI Triage + Top Match Result */}
            {triage && (
              <div className="animate-enter mt-3 space-y-2 rounded-lg border border-slate-700 bg-[#090D16] p-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        triage.severity === 'Critical'
                          ? 'bg-[#DC2626] text-white'
                          : triage.severity === 'Urgent'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#0284C7] text-white'
                      }`}
                    >
                      {triage.severity}
                    </span>
                    <span className="font-semibold text-white">
                      {triage.requiredSpecialty} • {formatBedLabel(triage.requiredBedType)}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">{triage.source}</span>
                </div>

                {topRecommendation && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                    <div className="flex items-center gap-2.5">
                      <ScoreRing score={topRecommendation.score} />
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          #1 Recommended Match
                        </span>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-200">
                          {topRecommendation.explanation}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Compact Search & Filters */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-[#111827] p-3 shadow-md">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Greater Noida / NCR hospitals..."
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'icu', 'ventilator', 'oxygen', 'general'] as const).map((b) => (
                <button
                  key={b}
                  onClick={() => setBedFilter(b)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    bedFilter === b
                      ? 'bg-[#0284C7] text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {b === 'all' ? 'All' : formatBedLabel(b)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={specialtyFilter}
                onChange={(e) => setSpecialtyFilter(e.target.value as 'all' | Specialty)}
                className="rounded-lg border border-slate-700 bg-[#090D16] px-2 py-1 text-[11px] font-medium text-white outline-none [&>option]:bg-slate-900"
              >
                <option value="all">All Specialties</option>
                <option value="Cardiac">Cardiac</option>
                <option value="Trauma">Trauma</option>
                <option value="Neuro">Neuro</option>
                <option value="Pediatric">Pediatric</option>
                <option value="General">General</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'score' | 'distance' | 'availability')}
                className="rounded-lg border border-slate-700 bg-[#090D16] px-2 py-1 text-[11px] font-medium text-white outline-none [&>option]:bg-slate-900"
              >
                <option value="distance">Sort: Distance</option>
                <option value="availability">Sort: Availability</option>
                {effectiveRankings && <option value="score">Sort: Golden-Hour Score</option>}
              </select>
            </div>
          </div>

          {/* Dark Hospital Cards List */}
          <div className="space-y-2.5">
            {filteredHospitals.map(({ hospital, distanceKm, etaMins, scoreEntry }) => {
              const isTarget = state.activeDispatch?.hospitalId === hospital.id;
              const isSelected = selectedHospitalId === hospital.id;
              const totalLocked =
                hospital.lockedBeds.icu +
                hospital.lockedBeds.ventilator +
                hospital.lockedBeds.oxygen +
                hospital.lockedBeds.general;

              return (
                <div
                  key={hospital.id}
                  onClick={() => setSelectedHospitalId(hospital.id)}
                  className={`cursor-pointer rounded-xl border bg-[#111827] p-3.5 shadow-md transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-600 ${
                    isTarget
                      ? 'border-rose-500 ring-1 ring-rose-500/30'
                      : isSelected
                      ? 'border-sky-500 ring-1 ring-sky-500/30'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-sm font-bold text-white">
                          {hospital.name}
                        </h3>
                        {isTarget && (
                          <span className="shrink-0 rounded bg-[#DC2626] px-1.5 py-0.5 text-[9px] font-bold text-white">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="truncate">{hospital.area}</span>
                        <span className="font-mono-data tabular-nums inline-flex items-center gap-1 font-semibold text-sky-400">
                          <Clock className="h-3 w-3" />
                          {distanceKm} km • {etaMins}m
                        </span>
                      </div>
                    </div>

                    {scoreEntry && (
                      <span
                        className={`font-mono-data tabular-nums shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                          scoreEntry.disqualified
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {scoreEntry.disqualified ? '0/100' : `${scoreEntry.score}/100`}
                      </span>
                    )}
                  </div>

                  {/* 4 Bed Counters */}
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    {(['icu', 'ventilator', 'oxygen', 'general'] as BedType[]).map((bt) => {
                      const count = hospital.beds[bt];
                      const style = bedBadgeStyle(count);
                      return (
                        <div
                          key={bt}
                          className={`rounded-lg border px-1.5 py-1.5 text-center ${style.bg} ${style.border}`}
                        >
                          <div className="flex items-center justify-center gap-1 text-[9px] font-bold uppercase text-slate-300">
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                            {bt === 'ventilator' ? 'Vent' : bt === 'oxygen' ? 'O2' : bt === 'general' ? 'Gen' : 'ICU'}
                          </div>
                          <div className={`font-mono-data tabular-nums text-sm font-extrabold ${style.text}`}>
                            {count}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {hospital.specialties.slice(0, 3).map((spec) => (
                        <span
                          key={spec}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300"
                        >
                          {spec}
                        </span>
                      ))}
                      {totalLocked > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          <Lock className="h-2.5 w-2.5" />
                          {totalLocked}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const activeTriage = triage ?? {
                          severity: 'Critical',
                          requiredSpecialty: hospital.specialties[0] ?? 'General',
                          requiredBedType: bedFilter === 'all' ? 'icu' : bedFilter,
                          secondarySupport: 'Direct Route Dispatch',
                          clinicalSummary: `Emergency route requested for ${hospital.name}.`,
                          source: 'Direct Portal Route',
                        };
                        const created = dispatchAmbulance({
                          symptoms,
                          triage: activeTriage,
                          patientLat: patientLoc.lat,
                          patientLng: patientLoc.lng,
                          patientLabel: patientLoc.label,
                          preferredHospitalId: hospital.id,
                        });
                        if (!created) {
                          setDispatchError(
                            freeAmbulances.length === 0
                              ? 'All fleet ambulances are currently deployed. Admit an arrived patient or Reset to free units.'
                              : `Unable to reserve ${formatBedLabel(activeTriage.requiredBedType)} bed at ${hospital.name}.`
                          );
                        } else {
                          setDispatchError(null);
                        }
                      }}
                      disabled={
                        bedFilter !== 'all'
                          ? hospital.beds[bedFilter] <= 0
                          : hospital.beds.icu <= 0 &&
                            hospital.beds.ventilator <= 0 &&
                            hospital.beds.oxygen <= 0 &&
                            hospital.beds.general <= 0
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0284C7] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-500 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      <Navigation className="h-3 w-3" />
                      Route Here
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Healthcare Disclaimer & Credit inside dark panel */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-[#111827] p-2.5 text-[11px] text-slate-400">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                Prototype for demonstration &amp; triage assistance; not a substitute for certified
                emergency medical protocols.
              </span>
            </div>
            <div className="border-t border-slate-800 pt-2 text-center text-[11px] font-semibold text-slate-300">
              Made by <span className="text-sky-400">Anant</span> For You
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT PANEL: Crisp White OpenStreetMap (~65%+ width, full height) */}
      <section className="relative min-h-[480px] flex-1 bg-[#F1F5F9] lg:h-full">
        <LiveMap
          hospitals={state.hospitals}
          ambulances={state.ambulances}
          activeDispatch={state.activeDispatch}
          activeDispatches={activeDispatches}
          roadblocks={state.roadblocks}
          patientLocation={patientLoc}
          focusBedType={triage?.requiredBedType ?? (bedFilter === 'all' ? 'icu' : bedFilter)}
          highlightedHospitalId={selectedHospitalId ?? topRecommendation?.hospitalId}
          onSelectHospital={(id) => setSelectedHospitalId(id)}
          onFocusDispatch={focusDispatch}
          onMapClickLocation={(lat, lng) => {
            setCustomLocOpen(false);
            setPatientLoc({
              lat,
              lng,
              label: `Custom Pin (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
            });
          }}
          onReportRoadblock={(lat, lng) => triggerRoadblockReroute({ lat, lng })}
          onClearRoadblocks={clearRoadblocks}
          heightClass="h-[480px] lg:h-full"
          showFleetOverlay
          showBottomDispatchCard
        />
      </section>
    </div>
  );
};
