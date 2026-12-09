import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Ambulance,
  Building2,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLifeRoute } from '../context/LifeRouteContext';

export const Navbar: React.FC = () => {
  const {
    state,
    wsConnected,
    soundMuted,
    toggleSound,
    demoStatus,
    startLiveDemo,
    stopLiveDemo,
    resetSystem,
  } = useLifeRoute();
  const navigate = useNavigate();
  const activeList = state.activeDispatches ?? (state.activeDispatch ? [state.activeDispatch] : []);
  const dispatchCount = activeList.length;
  const hasDispatch = dispatchCount > 0;
  const hasReroute = activeList.some((d) => Boolean(d.rerouteAlert || d.roadblockAlert));

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 sm:px-3 py-1.5 text-xs sm:text-[13px] font-medium transition-all ${
      isActive
        ? 'bg-slate-800 text-white shadow-xs ring-1 ring-slate-700 font-semibold'
        : 'text-slate-400 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800 bg-[#0A0E17] text-white">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Brand Logo + Live Green Pulse Dot */}
        <div className="flex shrink-0 items-center gap-2.5">
          <img
            src="/liferoute-logo.png"
            alt="LifeRoute AI"
            className="h-9 w-auto shrink-0 object-contain"
          />
          <span className="font-display whitespace-nowrap text-[15px] font-extrabold tracking-tight text-white">
            LIFE ROUTE <span className="text-[#EF4444]">AI</span>
          </span>
          <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 xl:inline-flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            {wsConnected ? 'WS Live' : 'Live'}
          </span>
        </div>

        {/* Center: Sleek Segmented Tab Switcher */}
        <nav className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-[#111827] p-0.5">
          <NavLink to="/" end className={navLinkClass}>
            <Activity className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>Patient<span className="hidden lg:inline"> Portal</span></span>
          </NavLink>

          <NavLink to="/ambulance" className={navLinkClass}>
            <Ambulance className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>Ambulance<span className="hidden lg:inline"> Dispatch</span></span>
            {hasDispatch && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                  hasReroute
                    ? 'bg-[#DC2626] text-white animate-pulse'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                {hasReroute
                  ? 'REROUTED'
                  : dispatchCount > 1
                  ? `${dispatchCount} ACTIVE`
                  : 'ACTIVE'}
              </span>
            )}
          </NavLink>

          <NavLink to="/admin" className={navLinkClass}>
            <Building2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Hospital<span className="hidden lg:inline"> Admin</span></span>
            {hasDispatch && (
              <span className="relative flex h-2 w-2" title="Incoming Ambulance">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
              </span>
            )}
          </NavLink>
        </nav>

        {/* Right: Run Live Demo + Reset */}
        <div className="flex shrink-0 items-center gap-1.5">
          {demoStatus.running ? (
            <button
              onClick={stopLiveDemo}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-slate-700 transition hover:bg-slate-700 active:scale-95"
            >
              <Square className="h-3 w-3 fill-current text-red-400" />
              Stop Demo
            </button>
          ) : (
            <button
              onClick={() => startLiveDemo((path) => navigate(path))}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-red-700 active:scale-95"
            >
              <Play className="h-3 w-3 fill-current" />
              <span className="hidden sm:inline">Live Demo</span>
            </button>
          )}

          <button
            onClick={toggleSound}
            title={soundMuted ? 'Unmute dispatch & siren audio' : 'Mute dispatch & siren audio'}
            aria-label={soundMuted ? 'Unmute audio' : 'Mute audio'}
            className={`inline-flex items-center justify-center rounded-lg border px-2 py-1.5 text-xs font-medium transition active:scale-95 ${
              soundMuted
                ? 'border-slate-700 bg-[#111827] text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
            }`}
          >
            {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={resetSystem}
            title="Reset beds & dispatches"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Demo Progress Strip */}
      {demoStatus.running && (
        <div className="border-t border-slate-800 bg-black px-4 py-1.5 text-white">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              <span className="font-medium text-slate-100">{demoStatus.caption}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-800 sm:block">
                <div
                  className="h-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${(demoStatus.stepIndex / demoStatus.totalSteps) * 100}%` }}
                />
              </div>
              <span className="font-mono-data text-[11px] text-slate-300">
                {demoStatus.stepIndex}/{demoStatus.totalSteps}
              </span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
