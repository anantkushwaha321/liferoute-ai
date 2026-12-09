import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  CheckCircle2,
  Construction,
  HeartPulse,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Siren,
  Wrench,
  X,
} from 'lucide-react';
import { useLifeRoute } from '../context/LifeRouteContext';
import { DEFAULT_PATIENT_LOCATION, EMERGENCY_PRESETS } from '../data/seedData';
import {
  estimateRoadEtaSeconds,
  formatBedLabel,
  formatEtaClock,
  haversineKm,
} from '../services/aiEngine';
import { EcgWaveform } from './EcgWaveform';
import { LiveMap } from './LiveMap';

export const AmbulanceDashboard: React.FC = () => {
  const {
    state,
    runTriage,
    dispatchAmbulance,
    focusDispatch,
    updateVitals,
    simulateTargetExhaustion,
    simulateAmbulanceBreakdown,
    triggerNearestStabilization,
    completeStabilizationTransfer,
    triggerRoadblockReroute,
    clearRoadblocks,
    dismissRerouteAlert,
    dismissBreakdownAlert,
    dismissRoadblockAlert,
  } = useLifeRoute();
  const navigate = useNavigate();
  const activeDispatches =
    state.activeDispatches ?? (state.activeDispatch ? [state.activeDispatch] : []);
  const freeAmbs = state.ambulances.filter((a) => a.status === 'Available');
  const dispatch = state.activeDispatch;

  const [bp, setBp] = useState(dispatch?.vitals.bp ?? '148/94');
  const [spo2, setSpo2] = useState(dispatch?.vitals.spo2 ?? 89);
  const [pulse, setPulse] = useState(dispatch?.vitals.pulse ?? 116);
  const [consciousness, setConsciousness] = useState(
    dispatch?.vitals.consciousness ?? 'Anxious / Diaphoretic'
  );
  const [notes, setNotes] = useState(dispatch?.vitals.notes ?? '');
  const [vitalsSaved, setVitalsSaved] = useState(false);

  useEffect(() => {
    if (dispatch) {
      setBp(dispatch.vitals.bp);
      setSpo2(dispatch.vitals.spo2);
      setPulse(dispatch.vitals.pulse);
      setConsciousness(dispatch.vitals.consciousness);
      setNotes(dispatch.vitals.notes);
    }
  }, [dispatch?.id, dispatch?.vitals.updatedAt]);

  const handleQuickDispatch = async () => {
    const preset = EMERGENCY_PRESETS[0];
    const { triage } = await runTriage(preset.symptoms);
    dispatchAmbulance({ symptoms: preset.symptoms, triage });
  };

  const handleSendVitals = (e: React.FormEvent) => {
    e.preventDefault();
    updateVitals({ bp, spo2, pulse, consciousness, notes }, dispatch?.id);
    setVitalsSaved(true);
    window.setTimeout(() => setVitalsSaved(false), 2000);
  };

  const applyVitalsPreset = (preset: {
    bp: string;
    spo2: number;
    pulse: number;
    consciousness: string;
    notes: string;
  }) => {
    setBp(preset.bp);
    setSpo2(preset.spo2);
    setPulse(preset.pulse);
    setConsciousness(preset.consciousness);
    setNotes(preset.notes);
    updateVitals(preset, dispatch?.id);
    setVitalsSaved(true);
    window.setTimeout(() => setVitalsSaved(false), 2000);
  };

  const handleDispatchParallelUnit = async () => {
    const presetIdx = activeDispatches.length % EMERGENCY_PRESETS.length;
    const preset = EMERGENCY_PRESETS[presetIdx];
    const offsetLat = DEFAULT_PATIENT_LOCATION.lat + (activeDispatches.length % 2 === 1 ? 0.022 : -0.016);
    const offsetLng = DEFAULT_PATIENT_LOCATION.lng + (activeDispatches.length % 2 === 1 ? -0.021 : 0.018);
    const label =
      activeDispatches.length === 1
        ? 'Yamuna Expressway Sector 18'
        : 'Knowledge Park II Ring Road';
    const { triage } = await runTriage(preset.symptoms, offsetLat, offsetLng);
    dispatchAmbulance({
      symptoms: preset.symptoms,
      triage,
      patientLat: offsetLat,
      patientLng: offsetLng,
      patientLabel: label,
    });
  };

  if (!dispatch) {
    return (
      <div className="animate-enter mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
        <div className="premium-card overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-5">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
                <Ambulance className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400 ring-1 ring-emerald-500/30">
                    <Radio className="h-3 w-3 animate-pulse" />
                    EMS CAD READY
                  </span>
                  <span className="text-xs text-slate-400">Greater Noida / Delhi NCR Grid</span>
                </div>
                <h1 className="font-display mt-1 text-lg font-extrabold text-white">
                  Smart Ambulance Fleet Standby — 3 Units Online
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <EcgWaveform color="#38BDF8" className="hidden h-7 w-24 sm:block" />
              <button
                onClick={handleQuickDispatch}
                className="inline-flex items-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
              >
                <Siren className="h-4 w-4" />
                Dispatch Cardiac SOS
              </button>
              <button
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-700"
              >
                Patient Portal
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-slate-800 bg-[#090D16] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {state.ambulances.map((amb) => (
              <div key={amb.id} className="flex items-center justify-between px-6 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-data text-sm font-extrabold text-white">
                      {amb.id}
                    </span>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400 ring-1 ring-emerald-500/30">
                      {amb.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {amb.driverName} • {amb.vehicleType}
                  </div>
                </div>
                <span className="font-mono-data text-[11px] text-slate-400">{amb.phone}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Map remains bright white */}
        <div className="h-[520px] overflow-hidden rounded-2xl border border-slate-700 bg-[#F1F5F9] shadow-lg">
          <LiveMap
            hospitals={state.hospitals}
            ambulances={state.ambulances}
            activeDispatch={null}
            patientLocation={DEFAULT_PATIENT_LOCATION}
            heightClass="h-full"
            showFleetOverlay
            showBottomDispatchCard={false}
          />
        </div>
      </div>
    );
  }

  const targetHospital = state.hospitals.find((h) => h.id === dispatch.hospitalId);
  const bedLabel = formatBedLabel(dispatch.requiredBedType);
  const phaseStep = dispatch.phase === 'to_patient' ? 1 : dispatch.phase === 'to_hospital' ? 2 : 3;

  const pickupDistKm =
    dispatch.phase === 'to_patient'
      ? haversineKm(dispatch.ambulanceLat, dispatch.ambulanceLng, dispatch.patientLat, dispatch.patientLng)
      : 0;
  const hospitalDistKm =
    dispatch.phase === 'to_patient'
      ? haversineKm(dispatch.patientLat, dispatch.patientLng, dispatch.hospitalLat, dispatch.hospitalLng)
      : dispatch.phase === 'to_hospital'
      ? haversineKm(dispatch.ambulanceLat, dispatch.ambulanceLng, dispatch.hospitalLat, dispatch.hospitalLng)
      : 0;
  const pickupEtaSec = estimateRoadEtaSeconds(pickupDistKm);
  const hospitalEtaSec = estimateRoadEtaSeconds(hospitalDistKm);

  return (
    <div className="animate-enter mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      {/* Multi-Ambulance Concurrent Case Switcher */}
      <div className="premium-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Active Fleet Cases ({activeDispatches.length})
          </span>
          {activeDispatches.map((d) => {
            const isSelected = d.id === dispatch.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => focusDispatch(d.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? 'border-sky-400 bg-sky-500/20 text-white shadow-xs'
                    : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="font-mono-data rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {d.ambulanceId}
                </span>
                <span className="max-w-[140px] truncate">{d.hospitalName}</span>
                <span className="font-mono-data text-[10px] text-slate-400">
                  {d.phase === 'arrived' ? 'ER✓' : formatEtaClock(d.etaSeconds)}
                </span>
              </button>
            );
          })}
        </div>

        {freeAmbs.length > 0 && (
          <button
            type="button"
            onClick={handleDispatchParallelUnit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-600 hover:text-white active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            Dispatch Parallel Case ({freeAmbs[0].id})
          </button>
        )}
      </div>

      {dispatch.roadblockAlert && (
        <div className="animate-enter flex items-start justify-between gap-4 rounded-2xl border border-orange-400 bg-[#C2410C] px-5 py-4 text-white shadow-md">
          <div className="flex items-start gap-3">
            <Construction className="mt-0.5 h-5 w-5 shrink-0 text-orange-100" />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-white px-2 py-0.5 font-bold uppercase text-[#C2410C]">
                  {dispatch.roadblockAlert.action === 'hospital_switch'
                    ? 'Roadblock Bypassed • Switched Hospital'
                    : 'Traffic Jam Detour Active'}
                </span>
                <span className="font-semibold text-orange-100">
                  {dispatch.ambulanceId} • {dispatch.roadblockAlert.roadblockLabel}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold">{dispatch.roadblockAlert.reason}</p>
            </div>
          </div>
          <button
            onClick={() => dismissRoadblockAlert(dispatch.id)}
            className="rounded-lg p-1 text-orange-100 transition hover:bg-orange-800 hover:text-white"
            title="Dismiss roadblock alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {dispatch.stabilizationPlan && (
        <div
          className={`animate-enter flex flex-wrap items-start justify-between gap-4 rounded-2xl border px-5 py-4 text-white shadow-md ${
            dispatch.stabilizationPlan.stage === 'transferring_to_specialty'
              ? 'border-emerald-400 bg-emerald-700'
              : 'border-cyan-400 bg-[#0E3A5F]'
          }`}
        >
          <div className="flex items-start gap-3">
            <HeartPulse className="mt-0.5 h-5 w-5 shrink-0 text-cyan-200" />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-white px-2 py-0.5 font-bold uppercase text-slate-900">
                  {dispatch.stabilizationPlan.stage === 'to_stabilization'
                    ? 'Stage 1: Nearest Hospital Stabilization'
                    : dispatch.stabilizationPlan.stage === 'at_stabilization'
                    ? 'Stabilizing Patient at Nearest ER'
                    : 'Stage 2: Stabilized → Best Specialty Transfer'}
                </span>
                <span className="font-semibold text-cyan-100">
                  {dispatch.stabilizationPlan.stabilizationHospitalName} →{' '}
                  {dispatch.stabilizationPlan.finalHospitalName} ({dispatch.stabilizationPlan.finalScore}/100)
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold">{dispatch.stabilizationPlan.reason}</p>
            </div>
          </div>
          {dispatch.stabilizationPlan.stage !== 'transferring_to_specialty' && (
            <button
              type="button"
              onClick={() => completeStabilizationTransfer(dispatch.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-cyan-50 active:scale-95"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Stabilized — Transfer Now
            </button>
          )}
        </div>
      )}

      {dispatch.breakdownAlert && (
        <div className="animate-enter flex items-start justify-between gap-4 rounded-2xl border border-amber-400 bg-amber-600 px-5 py-4 text-white shadow-md">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-100" />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-white px-2 py-0.5 font-bold uppercase text-amber-800">
                  Backup Ambulance Auto-Dispatched
                </span>
                <span className="font-semibold text-amber-100">
                  {dispatch.breakdownAlert.failedAmbulanceId} (Breakdown) →{' '}
                  {dispatch.breakdownAlert.backupAmbulanceId} (Backup)
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold">{dispatch.breakdownAlert.reason}</p>
            </div>
          </div>
          <button
            onClick={() => dismissBreakdownAlert(dispatch.id)}
            className="rounded-lg p-1 text-amber-100 transition hover:bg-amber-700 hover:text-white"
            title="Dismiss breakdown alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {dispatch.rerouteAlert && (
        <div className="animate-enter flex items-start justify-between gap-4 rounded-2xl border border-red-400 bg-[#DC2626] px-5 py-4 text-white shadow-md">
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-amber-200" />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-white px-2 py-0.5 font-bold uppercase text-[#DC2626]">
                  Dynamic Auto Re-Route Triggered
                </span>
                <span className="font-semibold text-red-100">
                  {dispatch.rerouteAlert.fromHospital} → {dispatch.rerouteAlert.toHospital}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold">{dispatch.rerouteAlert.reason}</p>
            </div>
          </div>
          <button
            onClick={() => dismissRerouteAlert(dispatch.id)}
            className="rounded-lg p-1 text-red-100 transition hover:bg-red-700 hover:text-white"
            title="Dismiss alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sleek Black CAD Command Strip */}
      <div className="premium-card overflow-hidden rounded-2xl">
        <div className="grid grid-cols-1 divide-y divide-slate-800 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span>Active EMS Unit</span>
              <span className="rounded-md bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300 ring-1 ring-red-500/30">
                PRIORITY 1
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="font-mono-data text-xl font-extrabold text-white">
                {dispatch.ambulanceId}
              </span>
              <EcgWaveform color="#34D399" className="h-6 w-24" />
            </div>
            <div className="text-xs text-slate-400">
              {dispatch.driverName} • {dispatch.vehicleType}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              AI-Selected Destination
            </div>
            <div className="mt-1.5 truncate text-sm font-bold text-white">
              {dispatch.hospitalName}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="font-mono-data inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-400 ring-1 ring-emerald-500/30">
                <ShieldCheck className="h-3 w-3" />
                {dispatch.matchScore}/100
              </span>
              <span className="text-slate-400">
                {targetHospital?.beds[dispatch.requiredBedType] ?? 0} {bedLabel} open
              </span>
            </div>
          </div>

          <div className="bg-amber-500/5 p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Lock className="h-3 w-3" />
              Auto Bed-Locking System
            </div>
            <div className="mt-1.5 text-sm font-bold text-white">
              1 {bedLabel} Bed Reserved for {dispatch.ambulanceId}
            </div>
            <div className="mt-1.5 text-xs">
              {dispatch.bedLockConfirmed ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed by Hospital Admin
                </span>
              ) : (
                <span className="font-medium text-amber-300">Lock Active • Awaiting Desk Ack</span>
              )}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Split ETA (Pickup / Hospital)
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono-data tabular-nums text-xl font-extrabold text-sky-400">
                {dispatch.phase === 'to_patient' ? formatEtaClock(pickupEtaSec) : 'Picked Up'}
              </span>
              <span className="text-slate-600">/</span>
              <span className="font-mono-data tabular-nums text-xl font-extrabold text-rose-400">
                {dispatch.phase === 'arrived' ? 'Arrived' : formatEtaClock(hospitalEtaSec)}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {phaseStep === 1
                ? `${pickupDistKm} km to patient • ${hospitalDistKm} km to ER`
                : phaseStep === 2
                ? `Onboard • ${hospitalDistKm} km remaining to ER`
                : 'Arrived at Hospital ER Bay'}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800 bg-[#090D16] px-5 py-2.5">
          <div className="flex items-center justify-between gap-3 text-[11px] font-semibold">
            <span className={phaseStep >= 1 ? 'text-sky-400' : 'text-slate-600'}>
              1. Dispatch &amp; Pickup
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-700"
                style={{ width: `${phaseStep === 1 ? 50 : 100}%` }}
              />
            </div>
            <span className={phaseStep >= 2 ? 'text-amber-300' : 'text-slate-600'}>
              2. Patient Onboard Transit
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-700"
                style={{ width: `${phaseStep === 3 ? 100 : phaseStep === 2 ? 55 : 0}%` }}
              />
            </div>
            <span className={phaseStep === 3 ? 'text-emerald-400' : 'text-slate-600'}>
              3. ER Handover
            </span>
          </div>
        </div>
      </div>

      {/* Main Split: White Map + Sleek Black Paramedic Console */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3.5 lg:col-span-7">
          {/* Map stays bright white */}
          <div className="h-[490px] overflow-hidden rounded-2xl border border-slate-700 bg-[#F1F5F9] shadow-lg">
            <LiveMap
              hospitals={state.hospitals}
              ambulances={state.ambulances}
              activeDispatch={dispatch}
              activeDispatches={activeDispatches}
              roadblocks={state.roadblocks}
              patientLocation={{
                lat: dispatch.patientLat,
                lng: dispatch.patientLng,
                label: dispatch.patientLabel,
              }}
              focusBedType={dispatch.requiredBedType}
              onFocusDispatch={focusDispatch}
              onReportRoadblock={(lat, lng) =>
                triggerRoadblockReroute({ dispatchId: dispatch.id, lat, lng })
              }
              onClearRoadblocks={clearRoadblocks}
              heightClass="h-full"
              showFleetOverlay
              showBottomDispatchCard={false}
            />
          </div>

          <div className="premium-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
            <div className="min-w-[220px] flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Golden-Hour Route Explanation
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-200">
                {dispatch.matchExplanation}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void triggerRoadblockReroute({ dispatchId: dispatch.id })}
                disabled={dispatch.phase === 'arrived'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-500/40 bg-orange-500/15 px-3 py-2 text-xs font-semibold text-orange-300 transition hover:bg-[#EA580C] hover:text-white active:scale-95 disabled:opacity-40"
              >
                <Construction className="h-3.5 w-3.5" />
                Report Roadblock / Traffic Jam
              </button>
              <button
                type="button"
                onClick={() => triggerNearestStabilization(undefined, dispatch.id)}
                disabled={
                  dispatch.phase === 'arrived' ||
                  dispatch.stabilizationPlan?.stage === 'to_stabilization' ||
                  dispatch.stabilizationPlan?.stage === 'at_stabilization'
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-600 hover:text-white active:scale-95 disabled:opacity-40"
              >
                <HeartPulse className="h-3.5 w-3.5" />
                Ultra-Risky: Stabilize Nearest First
              </button>
              <button
                type="button"
                onClick={() => simulateAmbulanceBreakdown(dispatch.id)}
                disabled={dispatch.phase === 'arrived'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-600 hover:text-white active:scale-95 disabled:opacity-40"
              >
                <Wrench className="h-3.5 w-3.5" />
                Simulate Breakdown (Backup EMS)
              </button>
              <button
                type="button"
                onClick={() => simulateTargetExhaustion(dispatch.id)}
                disabled={dispatch.phase === 'arrived'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-[#DC2626] hover:text-white active:scale-95 disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Simulate Bed Exhaustion
              </button>
            </div>
          </div>
        </div>

        {/* Right: Black Paramedic Telemetry Console */}
        <div className="space-y-4 lg:col-span-5">
          <div className="premium-card rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <HeartPulse className="animate-heartbeat h-4 w-4 text-rose-400" />
                Live EMS Biometric Feed
              </span>
              <EcgWaveform color="#10b981" className="h-5 w-24" />
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-800 rounded-xl border border-slate-800 bg-[#090D16]">
              <div className="p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-400">BP</div>
                <div className="font-mono-data tabular-nums mt-0.5 text-lg font-extrabold text-white">
                  {bp}
                </div>
                <div className="text-[10px] text-slate-500">mmHg</div>
              </div>
              <div className="p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-400">SpO2</div>
                <div
                  className={`font-mono-data tabular-nums mt-0.5 text-lg font-extrabold ${
                    spo2 < 90 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {spo2}%
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      spo2 < 90 ? 'bg-rose-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, spo2))}%` }}
                  />
                </div>
              </div>
              <div className="p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-400">Pulse</div>
                <div className="font-mono-data tabular-nums mt-0.5 text-lg font-extrabold text-amber-300">
                  {pulse}
                </div>
                <div className="text-[10px] text-slate-500">bpm</div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
              <span className="font-medium text-white">{dispatch.triage.severity} • {dispatch.triage.requiredSpecialty}</span>
              <span className="truncate text-[11px] text-slate-400">{consciousness}</span>
            </div>
          </div>

          <form
            onSubmit={handleSendVitals}
            className="premium-card space-y-3 rounded-2xl p-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Pre-Arrival Vitals Controls
                </h2>
                <p className="text-xs text-slate-400">
                  Syncs instantaneously to {dispatch.hospitalName}
                </p>
              </div>
              {vitalsSaved && (
                <span className="animate-enter rounded-md bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
                  Synced Live
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  applyVitalsPreset({
                    bp: '164/102',
                    spo2: 85,
                    pulse: 128,
                    consciousness: 'Severe Chest Pain / Diaphoretic',
                    notes: 'High-flow O2 10L + Aspirin given; STEMI alert.',
                  })
                }
                className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/25"
              >
                + STEMI / Hypoxic
              </button>
              <button
                type="button"
                onClick={() =>
                  applyVitalsPreset({
                    bp: '88/58',
                    spo2: 91,
                    pulse: 132,
                    consciousness: 'Lethargic (GCS 11)',
                    notes: 'IV fluid bolus 500mL running; trauma bay requested.',
                  })
                }
                className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/25"
              >
                + Hypotensive Shock
              </button>
              <button
                type="button"
                onClick={() =>
                  applyVitalsPreset({
                    bp: '126/82',
                    spo2: 96,
                    pulse: 92,
                    consciousness: 'Alert & Stabilizing',
                    notes: 'Responding to oxygen and bronchodilator therapy.',
                  })
                }
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                + Stabilizing
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400">BP (mmHg)</label>
                <input
                  type="text"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  className="font-mono-data tabular-nums mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-sm font-bold text-white outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400">SpO2 (%)</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={spo2}
                  onChange={(e) => setSpo2(Number(e.target.value))}
                  className="font-mono-data tabular-nums mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-sm font-bold text-white outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400">Pulse (bpm)</label>
                <input
                  type="number"
                  min={30}
                  max={220}
                  value={pulse}
                  onChange={(e) => setPulse(Number(e.target.value))}
                  className="font-mono-data tabular-nums mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-sm font-bold text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400">
                Paramedic Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400"
              />
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-500 active:scale-95"
            >
              <Send className="h-3.5 w-3.5" />
              Stream Vitals to Hospital Desk
            </button>
          </form>

          <div className="premium-card rounded-2xl p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              Dispatch Event Log
            </div>
            <div className="max-h-28 space-y-1.5 overflow-y-auto text-xs">
              {state.events.slice(0, 5).map((evt) => (
                <div
                  key={evt.id}
                  className={`rounded-lg px-2.5 py-1.5 ${
                    evt.type === 'reroute' || evt.type === 'alert'
                      ? 'bg-rose-500/15 font-semibold text-rose-300'
                      : 'bg-[#090D16] text-slate-300'
                  }`}
                >
                  {evt.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
