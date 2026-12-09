import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertOctagon, Lock, ShieldCheck, X } from 'lucide-react';
import { LifeRouteProvider, useLifeRoute } from './context/LifeRouteContext';
import { Navbar } from './components/Navbar';
import { MedicalBackdrop } from './components/MedicalBackdrop';
import { PatientPortal } from './components/PatientPortal';
import { AmbulanceDashboard } from './components/AmbulanceDashboard';
import { HospitalAdmin } from './components/HospitalAdmin';

const ClinicalToastOverlay: React.FC = () => {
  const { state } = useLifeRoute();
  const [toast, setToast] = useState<{
    id: string;
    tone: 'reroute' | 'lock';
    title: string;
    message: string;
  } | null>(null);
  const lastSeenIdRef = useRef<string>(state.events[0]?.id ?? '');

  useEffect(() => {
    const latest = state.events[0];
    if (!latest || latest.id === lastSeenIdRef.current) return;
    lastSeenIdRef.current = latest.id;

    if (latest.type === 'reroute' || latest.type === 'alert') {
      setToast({
        id: latest.id,
        tone: 'reroute',
        title: latest.message.includes('ROADBLOCK')
          ? 'Roadblock Auto Re-Routing'
          : latest.message.includes('STABILIZE-FIRST')
          ? 'Stabilize-First Pit-Stop'
          : latest.message.includes('BREAKDOWN')
          ? 'Backup Ambulance Auto-Dispatched'
          : 'Dynamic Auto Re-Routing',
        message: latest.message,
      });
    } else if (latest.type === 'dispatch' || latest.type === 'admin') {
      setToast({
        id: latest.id,
        tone: 'lock',
        title: latest.type === 'admin' ? 'Bed Lock Confirmed' : 'Auto Bed Lock Active',
        message: latest.message,
      });
    }
  }, [state.events]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!toast) return null;

  return (
    <div className="animate-enter fixed bottom-4 right-4 z-[1000] w-full max-w-sm px-4 sm:px-0">
      <div
        className={`flex items-start gap-3 rounded-xl border bg-[#111827] p-3.5 text-white shadow-xl ${
          toast.tone === 'reroute' ? 'border-rose-500/60' : 'border-emerald-500/40'
        }`}
      >
        <div
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            toast.tone === 'reroute'
              ? 'bg-rose-500/20 text-rose-400'
              : 'bg-emerald-500/20 text-emerald-400'
          }`}
        >
          {toast.tone === 'reroute' ? (
            <AlertOctagon className="h-4 w-4" />
          ) : (
            <Lock className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white">{toast.title}</div>
          <p className="mt-0.5 text-xs text-slate-300">{toast.message}</p>
        </div>
        <button
          onClick={() => setToast(null)}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

const AppShell: React.FC = () => {
  const location = useLocation();
  const isMapHome = location.pathname === '/';

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0A0E17] text-slate-100">
      <MedicalBackdrop />
      <Navbar />
      <ClinicalToastOverlay />

      <main className="relative z-10 flex-1">
        <Routes>
          <Route path="/" element={<PatientPortal />} />
          <Route path="/ambulance" element={<AmbulanceDashboard />} />
          <Route path="/admin" element={<HospitalAdmin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {!isMapHome && (
        <footer className="relative z-10 border-t border-slate-800 bg-[#0A0E17] py-3.5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-400 sm:px-6">
            <div className="flex items-center gap-2 font-medium text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>
                Prototype for demonstration &amp; triage assistance; not a substitute for certified
                emergency medical protocols.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span>LifeRoute AI • OpenStreetMap + OSRM Routing</span>
              <span className="rounded-full border border-slate-700 bg-[#111827] px-2.5 py-0.5 font-semibold text-white">
                Made by <span className="text-sky-400">Anant</span> For You
              </span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <LifeRouteProvider>
        <AppShell />
      </LifeRouteProvider>
    </BrowserRouter>
  );
};

export default App;
