import React from 'react';
import {
  Activity,
  Ambulance,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  HeartPulse,
  Lock,
  Minus,
  Plus,
  UserCheck,
  Wind,
} from 'lucide-react';
import { useLifeRoute } from '../context/LifeRouteContext';
import { formatBedLabel, formatEtaClock } from '../services/aiEngine';
import { BedType } from '../types';
import { EcgWaveform } from './EcgWaveform';
import { SurgeForecastWidget } from './SurgeForecastWidget';

const BED_META: Record<BedType, { icon: React.ReactNode; accent: string }> = {
  icu: { icon: <HeartPulse className="h-3.5 w-3.5 text-rose-400" />, accent: 'border-t-rose-500' },
  ventilator: { icon: <Wind className="h-3.5 w-3.5 text-amber-300" />, accent: 'border-t-amber-400' },
  oxygen: { icon: <Activity className="h-3.5 w-3.5 text-sky-400" />, accent: 'border-t-sky-400' },
  general: { icon: <BedDouble className="h-3.5 w-3.5 text-emerald-400" />, accent: 'border-t-emerald-400' },
};

const CapacityRing: React.FC<{ open: number; total: number }> = ({ open, total }) => {
  const occupiedPct = Math.round(((total - open) / Math.max(1, total)) * 100);
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (occupiedPct / 100) * circumference;
  const color = occupiedPct >= 85 ? '#FB7185' : occupiedPct >= 65 ? '#FBBF24' : '#38BDF8';

  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44">
          <circle cx="22" cy="22" r={radius} fill="none" stroke="#1E293B" strokeWidth="4.5" />
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.6s ease-out' }}
          />
        </svg>
        <span className="font-mono-data absolute text-[11px] font-extrabold text-white">
          {occupiedPct}%
        </span>
      </div>
      <div className="hidden text-xs sm:block">
        <div className="font-bold text-white">Occupancy</div>
        <div className="font-mono-data text-[11px] text-slate-400">
          {open} open / {total} total
        </div>
      </div>
    </div>
  );
};

export const HospitalAdmin: React.FC = () => {
  const {
    state,
    updateHospitalBeds,
    confirmBedLock,
    markPatientAdmitted,
    selectAdminHospital,
    completeStabilizationTransfer,
    focusDispatch,
  } = useLifeRoute();

  const selectedHospital =
    state.hospitals.find((h) => h.id === state.selectedAdminHospitalId) ?? state.hospitals[0];

  const allDispatches =
    state.activeDispatches ?? (state.activeDispatch ? [state.activeDispatch] : []);
  const incomingListForSelected = allDispatches.filter(
    (d) => d.hospitalId === selectedHospital.id
  );
  const incomingForSelected =
    incomingListForSelected.find((d) => d.id === state.focusedDispatchId) ??
    incomingListForSelected[0] ??
    null;

  const totalOpenAll =
    selectedHospital.beds.icu +
    selectedHospital.beds.ventilator +
    selectedHospital.beds.oxygen +
    selectedHospital.beds.general;
  const totalCapAll =
    selectedHospital.totalBeds.icu +
    selectedHospital.totalBeds.ventilator +
    selectedHospital.totalBeds.oxygen +
    selectedHospital.totalBeds.general;

  return (
    <div className="animate-enter mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      {/* Sleek Black Hospital Operations Header */}
      <div className="premium-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-4">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-extrabold text-white">
                {selectedHospital.name}
              </h1>
              {incomingForSelected && (
                <span className="animate-pulse rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  Incoming {incomingForSelected.ambulanceId}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {selectedHospital.area} • {selectedHospital.specialties.join(' • ')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <CapacityRing open={totalOpenAll} total={totalCapAll} />

          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2">
            <label className="text-xs font-medium text-slate-400">Hospital:</label>
            <select
              value={selectedHospital.id}
              onChange={(e) => selectAdminHospital(e.target.value)}
              className="bg-transparent text-xs font-bold text-white outline-none [&>option]:bg-slate-900 [&>option]:text-white"
            >
              {state.hospitals.map((h) => {
                const count = allDispatches.filter((d) => d.hospitalId === h.id).length;
                return (
                  <option key={h.id} value={h.id}>
                    {count > 0 ? `[INCOMING${count > 1 ? ` x${count}` : ''}] ${h.name}` : h.name}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-6">
          <div className="premium-card rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display flex items-center gap-2 text-sm font-bold text-white">
                  <BedDouble className="h-4 w-4 text-sky-400" />
                  Instant Bed Inventory Control
                </h2>
                <p className="text-xs text-slate-400">
                  Updates propagate in real time to Patient Portal and Ambulance Dispatch.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {(['icu', 'ventilator', 'oxygen', 'general'] as BedType[]).map((bedType) => {
                const open = selectedHospital.beds[bedType];
                const total = selectedHospital.totalBeds[bedType];
                const locked = selectedHospital.lockedBeds[bedType];
                const isTargetedBed = incomingForSelected?.requiredBedType === bedType;
                const pct = Math.round((open / Math.max(1, total)) * 100);
                const meta = BED_META[bedType];

                return (
                  <div
                    key={bedType}
                    className={`rounded-xl border border-t-2 ${meta.accent} p-4 transition-all ${
                      isTargetedBed
                        ? 'border-amber-400/60 bg-amber-500/10 ring-1 ring-amber-400/20'
                        : 'border-slate-800 bg-[#090D16] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-200">
                        {meta.icon}
                        {formatBedLabel(bedType)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          open >= 3
                            ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                            : open >= 1
                            ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30'
                        }`}
                      >
                        {open >= 3 ? 'Available' : open >= 1 ? 'Filling Fast' : 'Full'}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div>
                        <span className="font-mono-data tabular-nums text-3xl font-extrabold text-white">
                          {open}
                        </span>
                        <span className="font-mono-data text-xs text-slate-500"> / {total}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateHospitalBeds(selectedHospital.id, bedType, -1)}
                          disabled={open <= 0}
                          aria-label={`Decrease ${bedType} beds`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 transition hover:border-rose-400 hover:bg-rose-500/20 hover:text-rose-200 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateHospitalBeds(selectedHospital.id, bedType, 1)}
                          disabled={open >= total}
                          aria-label={`Increase ${bedType} beds`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 transition hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-200 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          open >= 3 ? 'bg-emerald-400' : open >= 1 ? 'bg-amber-400' : 'bg-rose-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                      {locked > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                          <Lock className="h-3 w-3" />
                          {locked} locked for EMS
                        </span>
                      ) : (
                        <span>0 locked</span>
                      )}
                      {isTargetedBed && open > 0 && (
                        <span className="font-medium text-amber-300">0 auto-reroutes</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <SurgeForecastWidget
            hospital={selectedHospital}
            incomingCount={incomingForSelected ? 1 : 0}
          />
        </section>

        <section className="space-y-4 lg:col-span-6">
          <div className="premium-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display flex items-center gap-2 text-sm font-bold text-white">
                <Ambulance className="h-4 w-4 text-rose-400" />
                Incoming Ambulance Alerts &amp; Pre-Arrival Vitals
              </h2>
              {incomingForSelected && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${
                    incomingForSelected.phase === 'arrived'
                      ? 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      incomingForSelected.phase === 'arrived'
                        ? 'bg-emerald-400'
                        : 'animate-ping bg-rose-400'
                    }`}
                  />
                  {incomingForSelected.phase === 'arrived' ? 'ARRIVED AT ER' : 'EN ROUTE'}
                </span>
              )}
            </div>

            {allDispatches.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-[#090D16] p-8 text-center">
                <EcgWaveform color="#38BDF8" className="mx-auto mb-2 h-7 w-28 opacity-80" />
                <p className="text-xs font-semibold text-white">
                  No incoming ambulances on the network.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Dispatch an ambulance from the Patient Portal or click Live Demo.
                </p>
              </div>
            ) : !incomingForSelected ? (
              <div className="animate-enter mt-4 space-y-2.5 rounded-xl border border-slate-700 bg-[#090D16] p-4">
                <div className="text-xs font-bold text-white">
                  {allDispatches.length} Active Dispatch{allDispatches.length > 1 ? 'es' : ''} on Network
                </div>
                {allDispatches.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F1A] px-3 py-2"
                  >
                    <div className="text-xs text-slate-300">
                      <span className="font-mono-data font-bold text-rose-400">{d.ambulanceId}</span>{' '}
                      → <span className="font-semibold text-white">{d.hospitalName}</span>
                    </div>
                    <button
                      onClick={() => {
                        focusDispatch(d.id);
                        selectAdminHospital(d.hospitalId);
                      }}
                      className="rounded-lg bg-[#0284C7] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
                    >
                      Switch Here
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="animate-enter mt-4 space-y-3.5">
                {incomingListForSelected.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#090D16] px-3 py-2">
                    <span className="text-[11px] font-semibold text-slate-400">
                      {incomingListForSelected.length} units incoming here:
                    </span>
                    {incomingListForSelected.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => focusDispatch(d.id)}
                        className={`font-mono-data rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                          d.id === incomingForSelected.id
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {d.ambulanceId}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#090D16] px-4 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-data rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-bold text-white">
                        {incomingForSelected.ambulanceId}
                      </span>
                      <span className="text-xs font-bold text-white">
                        {incomingForSelected.triage.severity} •{' '}
                        {incomingForSelected.triage.requiredSpecialty}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {incomingForSelected.driverName} • {incomingForSelected.vehicleType}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1 text-[11px] font-medium text-slate-400">
                      <Clock className="h-3 w-3 text-rose-400" />
                      {incomingForSelected.phase === 'to_patient'
                        ? 'Total ETA (Pickup + Transit)'
                        : 'ER Arrival ETA'}
                    </div>
                    <div className="font-mono-data tabular-nums text-lg font-extrabold text-white">
                      {incomingForSelected.phase === 'arrived'
                        ? 'ARRIVED'
                        : formatEtaClock(incomingForSelected.etaSeconds)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-amber-200">
                    <Lock className="h-3.5 w-3.5 text-amber-300" />
                    1 {formatBedLabel(incomingForSelected.requiredBedType)} Bed Reserved for{' '}
                    {incomingForSelected.ambulanceId}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      incomingForSelected.bedLockConfirmed
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-400/20 text-amber-200'
                    }`}
                  >
                    {incomingForSelected.bedLockConfirmed ? 'Confirmed' : 'Pending Ack'}
                  </span>
                </div>

                {incomingForSelected.roadblockAlert && (
                  <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 px-4 py-2.5 text-xs text-orange-200">
                    <span className="font-bold uppercase text-orange-300">
                      {incomingForSelected.roadblockAlert.action === 'hospital_switch'
                        ? 'Roadblock Bypassed • Re-Routed'
                        : 'Traffic Jam Detour Active'}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-300">
                      {incomingForSelected.roadblockAlert.reason}
                    </span>
                  </div>
                )}

                {incomingForSelected.stabilizationPlan && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs">
                    <div className="text-cyan-100">
                      <span className="font-bold uppercase text-cyan-300">
                        {incomingForSelected.stabilizationPlan.stage === 'transferring_to_specialty'
                          ? 'Post-Stabilization Specialty Transfer'
                          : 'Stabilize-First Pit-Stop (Nearest ER)'}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-slate-300">
                        {incomingForSelected.stabilizationPlan.reason}
                      </span>
                    </div>
                    {incomingForSelected.stabilizationPlan.stage !== 'transferring_to_specialty' && (
                      <button
                        type="button"
                        onClick={() => completeStabilizationTransfer(incomingForSelected.id)}
                        className="rounded-lg bg-cyan-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-cyan-300"
                      >
                        Transfer to #1 Specialty Hospital
                      </button>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-slate-800 bg-[#090D16] px-4 py-3 text-xs">
                  <div className="font-semibold text-white">
                    {incomingForSelected.symptoms}
                  </div>
                  <div className="mt-1 text-slate-400">
                    {incomingForSelected.triage.clinicalSummary}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#050811] p-4 text-white">
                  <div className="mb-3 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-semibold text-emerald-400">
                      <HeartPulse className="animate-heartbeat h-4 w-4 text-rose-400" />
                      Live Pre-Arrival Vitals
                      <EcgWaveform color="#10b981" className="h-5 w-20" />
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {incomingForSelected.vitals.consciousness}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-slate-800 rounded-xl border border-slate-800 bg-black/50">
                    <div className="p-3">
                      <div className="text-[10px] font-medium uppercase text-slate-400">BP</div>
                      <div className="font-mono-data tabular-nums mt-0.5 text-base font-bold text-white">
                        {incomingForSelected.vitals.bp}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[10px] font-medium uppercase text-slate-400">SpO2</div>
                      <div
                        className={`font-mono-data tabular-nums mt-0.5 text-base font-bold ${
                          incomingForSelected.vitals.spo2 < 90
                            ? 'text-rose-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {incomingForSelected.vitals.spo2}%
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[10px] font-medium uppercase text-slate-400">Pulse</div>
                      <div className="font-mono-data tabular-nums mt-0.5 text-base font-bold text-amber-300">
                        {incomingForSelected.vitals.pulse} bpm
                      </div>
                    </div>
                  </div>

                  {incomingForSelected.vitals.notes && (
                    <p className="mt-2.5 text-xs text-slate-300">
                      <span className="font-semibold text-white">Note:</span>{' '}
                      {incomingForSelected.vitals.notes}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => confirmBedLock(incomingForSelected.id)}
                    disabled={incomingForSelected.bedLockConfirmed}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-500 active:scale-95 disabled:bg-emerald-500/20 disabled:text-emerald-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {incomingForSelected.bedLockConfirmed
                      ? 'Bed Lock Confirmed'
                      : 'Confirm Bed Lock'}
                  </button>

                  <button
                    type="button"
                    onClick={() => markPatientAdmitted(incomingForSelected.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 active:scale-95"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Mark Patient Admitted
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="premium-card rounded-2xl p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              Network Sync Audit Log
            </div>
            <div className="max-h-52 space-y-1.5 overflow-y-auto text-xs">
              {state.events.map((evt) => (
                <div
                  key={evt.id}
                  className={`flex items-start justify-between gap-3 rounded-lg px-3 py-2 ${
                    evt.type === 'reroute' || evt.type === 'alert'
                      ? 'bg-rose-500/15 font-semibold text-rose-300'
                      : evt.type === 'admit'
                      ? 'bg-emerald-500/15 font-semibold text-emerald-300'
                      : 'bg-[#090D16] text-slate-300'
                  }`}
                >
                  <span className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        evt.type === 'reroute' || evt.type === 'alert'
                          ? 'bg-rose-400'
                          : evt.type === 'admit'
                          ? 'bg-emerald-400'
                          : 'bg-sky-400'
                      }`}
                    />
                    {evt.message}
                  </span>
                  <span className="font-mono-data tabular-nums shrink-0 text-[10px] text-slate-500">
                    {new Date(evt.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
