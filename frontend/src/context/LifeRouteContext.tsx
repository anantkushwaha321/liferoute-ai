import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActiveDispatch,
  AmbulanceUnit,
  BedType,
  DispatchPhase,
  Hospital,
  HospitalScore,
  LifeRouteState,
  PatientVitals,
  RoadblockAlert,
  RoadblockZone,
  StabilizationPlan,
  SystemEvent,
  TriageResult,
} from '../types';
import { createInitialState, DEFAULT_PATIENT_LOCATION, EMERGENCY_PRESETS } from '../data/seedData';
import {
  analyzeSymptomsWithAI,
  estimateRoadEtaSeconds,
  formatBedLabel,
  haversineKm,
  scoreHospitals,
} from '../services/aiEngine';
import {
  fetchRoadDetourRoute,
  fetchRoadRoute,
  pointToPolylineDistanceKm,
  samplePointAlongRoute,
} from '../services/routingService';
import { soundEngine } from '../services/soundEngine';

const STORAGE_KEY = 'liferoute_ai_state_v1';
const CHANNEL_NAME = 'liferoute_ai_sync_v1';
const LEADER_KEY = 'liferoute_ai_gps_leader_v1';

export interface DemoStatus {
  running: boolean;
  stepIndex: number;
  totalSteps: number;
  caption: string;
}

interface LifeRouteContextValue {
  state: LifeRouteState;
  wsConnected: boolean;
  soundMuted: boolean;
  toggleSound: () => void;
  demoStatus: DemoStatus;
  runTriage: (symptoms: string, lat?: number, lng?: number) => Promise<{
    triage: TriageResult;
    rankings: HospitalScore[];
  }>;
  dispatchAmbulance: (params: {
    symptoms: string;
    triage: TriageResult;
    patientLat?: number;
    patientLng?: number;
    patientLabel?: string;
    preferredHospitalId?: string;
    stabilizeFirst?: boolean;
  }) => ActiveDispatch | null;
  focusDispatch: (dispatchId: string) => void;
  updateHospitalBeds: (hospitalId: string, bedType: BedType, delta: number) => void;
  updateVitals: (vitals: Omit<PatientVitals, 'updatedAt'>, dispatchId?: string) => void;
  simulateTargetExhaustion: (dispatchId?: string) => void;
  simulateAmbulanceBreakdown: (dispatchId?: string) => void;
  triggerNearestStabilization: (reason?: string, dispatchId?: string) => void;
  completeStabilizationTransfer: (dispatchId?: string) => void;
  triggerRoadblockReroute: (params?: {
    dispatchId?: string;
    lat?: number;
    lng?: number;
    label?: string;
  }) => Promise<void>;
  clearRoadblocks: () => void;
  confirmBedLock: (dispatchId?: string) => void;
  markPatientAdmitted: (dispatchId?: string) => void;
  selectAdminHospital: (hospitalId: string) => void;
  dismissRerouteAlert: (dispatchId?: string) => void;
  dismissBreakdownAlert: (dispatchId?: string) => void;
  dismissRoadblockAlert: (dispatchId?: string) => void;
  resetSystem: () => void;
  startLiveDemo: (onNavigate?: (path: string) => void) => void;
  stopLiveDemo: () => void;
}

const LifeRouteContext = createContext<LifeRouteContextValue | null>(null);

function getDispatches(state: LifeRouteState): ActiveDispatch[] {
  if (Array.isArray(state.activeDispatches)) return state.activeDispatches;
  return state.activeDispatch ? [state.activeDispatch] : [];
}

function resolveFocusedDispatch(
  dispatches: ActiveDispatch[],
  preferredId?: string | null
): ActiveDispatch | null {
  if (dispatches.length === 0) return null;
  if (preferredId) {
    const match = dispatches.find((d) => d.id === preferredId);
    if (match) return match;
  }
  return dispatches[0];
}

function withSyncedDispatches(
  state: LifeRouteState,
  dispatches: ActiveDispatch[],
  preferredFocusId?: string | null
): LifeRouteState {
  const focusCandidate =
    preferredFocusId !== undefined ? preferredFocusId : state.focusedDispatchId;
  const focused = resolveFocusedDispatch(dispatches, focusCandidate);
  return {
    ...state,
    activeDispatches: dispatches,
    focusedDispatchId: focused?.id ?? null,
    activeDispatch: focused,
    roadblocks: state.roadblocks ?? [],
  };
}

function normalizeState(raw: LifeRouteState): LifeRouteState {
  const dispatches = getDispatches(raw);
  return withSyncedDispatches(raw, dispatches, raw.focusedDispatchId ?? raw.activeDispatch?.id ?? null);
}

function findNearestStabilizationHospital(
  hospitals: Hospital[],
  originLat: number,
  originLng: number
): { hospital: Hospital; bedType: BedType; distanceKm: number } | null {
  const candidates = hospitals
    .map((h) => {
      const distanceKm = haversineKm(originLat, originLng, h.lat, h.lng);
      const bedPriority: BedType[] = ['icu', 'oxygen', 'ventilator', 'general'];
      const openBedType = bedPriority.find((bt) => h.beds[bt] > 0) ?? null;
      return { hospital: h, bedType: openBedType, distanceKm };
    })
    .filter(
      (x): x is { hospital: Hospital; bedType: BedType; distanceKm: number } =>
        x.bedType !== null
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);

  return candidates[0] ?? null;
}

function loadPersistedState(): LifeRouteState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LifeRouteState;
      if (parsed && Array.isArray(parsed.hospitals) && Array.isArray(parsed.ambulances)) {
        return normalizeState(parsed);
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return normalizeState(createInitialState());
}

function makeEvent(type: SystemEvent['type'], message: string): SystemEvent {
  return {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    type,
    message,
  };
}

function releaseHospitalLock(
  hospitals: Hospital[],
  hospitalId: string,
  bedType: BedType,
  bedLockActive: boolean
): Hospital[] {
  if (!bedLockActive) return hospitals;
  return hospitals.map((h) => {
    if (h.id !== hospitalId) return h;
    return {
      ...h,
      beds: { ...h.beds, [bedType]: h.beds[bedType] + 1 },
      lockedBeds: { ...h.lockedBeds, [bedType]: Math.max(0, h.lockedBeds[bedType] - 1) },
    };
  });
}

function lockHospitalBed(hospitals: Hospital[], hospitalId: string, bedType: BedType): Hospital[] {
  return hospitals.map((h) => {
    if (h.id !== hospitalId) return h;
    return {
      ...h,
      beds: { ...h.beds, [bedType]: Math.max(0, h.beds[bedType] - 1) },
      lockedBeds: { ...h.lockedBeds, [bedType]: h.lockedBeds[bedType] + 1 },
    };
  });
}

export const LifeRouteProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<LifeRouteState>(() => loadPersistedState());
  const [wsConnected, setWsConnected] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [demoStatus, setDemoStatus] = useState<DemoStatus>({
    running: false,
    stepIndex: 0,
    totalSteps: 6,
    caption: '',
  });

  const channelRef = useRef<BroadcastChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const tabIdRef = useRef<string>(`tab-${Math.random().toString(36).slice(2, 9)}`);
  const demoTimersRef = useRef<number[]>([]);
  const prevPhasesRef = useRef<Record<string, DispatchPhase>>({});
  const stabTimersRef = useRef<Map<string, number>>(new Map());
  const stateRef = useRef(state);
  stateRef.current = state;

  const toggleSound = useCallback(() => {
    setSoundMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      if (!next) {
        soundEngine.unlock();
      }
      return next;
    });
  }, []);

  // Subtle ambient siren while ANY ambulance is en route + boarding chime per dispatch
  useEffect(() => {
    const dispatches = getDispatches(state);
    const prevMap = prevPhasesRef.current;
    const nextMap: Record<string, DispatchPhase> = {};

    let anyTransit = false;
    let anyPickup = false;

    for (const d of dispatches) {
      nextMap[d.id] = d.phase;
      if (d.phase === 'to_hospital' && prevMap[d.id] === 'to_patient') {
        soundEngine.playBoardingChime();
      }
      if (d.phase === 'to_hospital') anyTransit = true;
      else if (d.phase === 'to_patient') anyPickup = true;
    }

    prevPhasesRef.current = nextMap;

    if (soundMuted || (!anyTransit && !anyPickup)) {
      soundEngine.stopSiren();
      return;
    }

    soundEngine.startSiren(anyTransit ? 'transit' : 'soft');
  }, [state.activeDispatches, state.activeDispatch, soundMuted]);

  useEffect(() => {
    return () => soundEngine.stopSiren();
  }, []);

  const publishState = useCallback((next: LifeRouteState, pushWs = true) => {
    const normalized = normalizeState(next);
    const stamped: LifeRouteState = {
      ...normalized,
      updatedAt: new Date().toISOString(),
    };
    stateRef.current = stamped;
    setState(stamped);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
    } catch {
      // ignore quota errors
    }
    try {
      channelRef.current?.postMessage({
        type: 'STATE_SYNC',
        payload: stamped,
        sender: tabIdRef.current,
      });
    } catch {
      // ignore closed channel
    }
    if (pushWs && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'STATE_PUSH', payload: stamped }));
      } catch {
        // ignore ws send errors
      }
    }
  }, []);

  // BroadcastChannel + localStorage cross-tab sync
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const msg = event.data;
      if (msg?.type === 'STATE_SYNC' && msg.sender !== tabIdRef.current && msg.payload) {
        setState(normalizeState(msg.payload as LifeRouteState));
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as LifeRouteState;
          setState(normalizeState(parsed));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    let closed = false;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg?.type === 'STATE_SYNC' && msg.payload) {
            const norm = normalizeState(msg.payload as LifeRouteState);
            setState(norm);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(norm));
            } catch {
              // ignore
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) setWsConnected(false);
      };
      ws.onerror = () => {
        if (!closed) setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      closed = true;
      channel.close();
      window.removeEventListener('storage', handleStorage);
      wsRef.current?.close();
    };
  }, []);

  const rerouteSingleDispatchOnBedZero = useCallback(
    (curr: LifeRouteState, targetDispatchId: string, triggerReason: string): LifeRouteState => {
      const dispatches = getDispatches(curr);
      const dispatch = dispatches.find((d) => d.id === targetDispatchId);
      if (!dispatch || dispatch.phase === 'arrived') return curr;

      const oldHospitalId = dispatch.hospitalId;
      const oldHospitalName = dispatch.hospitalName;
      const bedType = dispatch.requiredBedType;
      const specialty = dispatch.triage.requiredSpecialty;

      let hospitals = releaseHospitalLock(curr.hospitals, oldHospitalId, bedType, dispatch.bedLockActive);

      const rankings = scoreHospitals(
        hospitals,
        dispatch.ambulanceLat,
        dispatch.ambulanceLng,
        bedType,
        specialty,
        [oldHospitalId]
      );
      const eligible = rankings.filter((r) => !r.disqualified);

      if (eligible.length === 0) {
        const alertEvent = makeEvent(
          'alert',
          `CRITICAL: ${oldHospitalName} exhausted ${formatBedLabel(bedType)} beds and no alternate bed is open for ${dispatch.ambulanceId}!`
        );
        const updated = dispatches.map((d) =>
          d.id === targetDispatchId
            ? {
                ...d,
                bedLockActive: false,
                rerouteAlert: {
                  id: `reroute-${Date.now()}`,
                  fromHospital: oldHospitalName,
                  toHospital: 'NO AVAILABLE HOSPITAL',
                  reason: `${triggerReason}. Manual escalation required immediately.`,
                  timestamp: new Date().toISOString(),
                },
              }
            : d
        );
        return {
          ...withSyncedDispatches(curr, updated),
          hospitals,
          events: [alertEvent, ...curr.events].slice(0, 30),
        };
      }

      const best = eligible[0];
      const nextHosp = hospitals.find((h) => h.id === best.hospitalId)!;
      hospitals = lockHospitalBed(hospitals, nextHosp.id, bedType);

      const rerouteMsg = `${oldHospitalName} ${formatBedLabel(bedType)} beds dropped to 0! Auto-rerouted ${dispatch.ambulanceId} to ${nextHosp.name} (Score ${best.score}/100, ${best.availableRequiredBeds} open, 1 bed locked).`;
      const isPickupLeg = dispatch.phase === 'to_patient';
      soundEngine.playRerouteAlert();

      const nextDispatches = dispatches.map((d) =>
        d.id === targetDispatchId
          ? {
              ...d,
              hospitalId: nextHosp.id,
              hospitalName: nextHosp.name,
              hospitalLat: nextHosp.lat,
              hospitalLng: nextHosp.lng,
              matchScore: best.score,
              matchExplanation: best.explanation,
              etaSeconds: Math.max(45, best.etaMins * 60),
              routeProgress: isPickupLeg ? d.routeProgress ?? 0 : 0,
              activeRouteCoords: isPickupLeg
                ? d.activeRouteCoords
                : ([
                    [d.ambulanceLat, d.ambulanceLng],
                    [nextHosp.lat, nextHosp.lng],
                  ] as [number, number][]),
              nextRouteCoords: isPickupLeg
                ? ([
                    [d.patientLat, d.patientLng],
                    [nextHosp.lat, nextHosp.lng],
                  ] as [number, number][])
                : undefined,
              bedLockActive: true,
              bedLockConfirmed: false,
              rerouteCount: d.rerouteCount + 1,
              rerouteAlert: {
                id: `reroute-${Date.now()}`,
                fromHospital: oldHospitalName,
                toHospital: nextHosp.name,
                reason: rerouteMsg,
                timestamp: new Date().toISOString(),
              },
            }
          : d
      );

      return {
        ...withSyncedDispatches(curr, nextDispatches),
        hospitals,
        selectedAdminHospitalId: nextHosp.id,
        events: [makeEvent('reroute', `DYNAMIC AUTO RE-ROUTE: ${rerouteMsg}`), ...curr.events].slice(
          0,
          30
        ),
      };
    },
    []
  );

  // Smooth GPS movement ticker for ALL concurrent active dispatches
  useEffect(() => {
    const interval = window.setInterval(() => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const hasMoving = dispatches.some((d) => d.phase !== 'arrived');
      if (!hasMoving) return;

      try {
        const leaderRaw = localStorage.getItem(LEADER_KEY);
        if (leaderRaw) {
          const leader = JSON.parse(leaderRaw) as { tabId: string; ts: number };
          if (leader.tabId !== tabIdRef.current && Date.now() - leader.ts < 1400) {
            return;
          }
        }
        localStorage.setItem(
          LEADER_KEY,
          JSON.stringify({ tabId: tabIdRef.current, ts: Date.now() })
        );
      } catch {
        // ignore storage lock errors
      }

      const nextEvents = [...curr.events];
      const ambPositions = new Map<string, { lat: number; lng: number }>();

      const nextDispatches = dispatches.map((dispatch) => {
        if (dispatch.phase === 'arrived') {
          ambPositions.set(dispatch.ambulanceId, {
            lat: dispatch.ambulanceLat,
            lng: dispatch.ambulanceLng,
          });
          return dispatch;
        }

        const targetLat = dispatch.phase === 'to_patient' ? dispatch.patientLat : dispatch.hospitalLat;
        const targetLng = dispatch.phase === 'to_patient' ? dispatch.patientLng : dispatch.hospitalLng;

        const activeCoords: [number, number][] =
          dispatch.activeRouteCoords && dispatch.activeRouteCoords.length >= 2
            ? dispatch.activeRouteCoords
            : [
                [dispatch.ambulanceLat, dispatch.ambulanceLng],
                [targetLat, targetLng],
              ];

        const nextProgress = Math.min(1, (dispatch.routeProgress ?? 0) + 0.065);
        const sampled = samplePointAlongRoute(activeCoords, nextProgress);

        let nextPhase: DispatchPhase = dispatch.phase;
        let nextEta = dispatch.etaSeconds;
        let nextRouteProgress = nextProgress;
        let nextActiveCoords: [number, number][] | undefined = activeCoords;
        let nextPlannedCoords = dispatch.nextRouteCoords;
        let nextStabilizationPlan: StabilizationPlan | null | undefined = dispatch.stabilizationPlan;
        let nextLat = sampled.lat;
        let nextLng = sampled.lng;

        if (nextProgress >= 1) {
          if (dispatch.phase === 'to_patient') {
            nextPhase = 'to_hospital';
            nextRouteProgress = 0;
            nextLat = dispatch.patientLat;
            nextLng = dispatch.patientLng;
            nextActiveCoords =
              dispatch.nextRouteCoords && dispatch.nextRouteCoords.length >= 2
                ? dispatch.nextRouteCoords
                : [
                    [dispatch.patientLat, dispatch.patientLng],
                    [dispatch.hospitalLat, dispatch.hospitalLng],
                  ];
            nextPlannedCoords = undefined;
            const legKm = haversineKm(
              dispatch.patientLat,
              dispatch.patientLng,
              dispatch.hospitalLat,
              dispatch.hospitalLng
            );
            nextEta = estimateRoadEtaSeconds(legKm);
            nextEvents.unshift(
              makeEvent(
                'dispatch',
                `${dispatch.ambulanceId} picked up patient at ${dispatch.patientLabel}. Proceeding to ${dispatch.hospitalName}.`
              )
            );
          } else if (dispatch.phase === 'to_hospital') {
            nextPhase = 'arrived';
            nextRouteProgress = 1;
            nextLat = dispatch.hospitalLat;
            nextLng = dispatch.hospitalLng;
            nextEta = 0;
            if (dispatch.stabilizationPlan?.stage === 'to_stabilization') {
              nextStabilizationPlan = {
                ...dispatch.stabilizationPlan,
                stage: 'at_stabilization',
              };
              nextEvents.unshift(
                makeEvent(
                  'admin',
                  `${dispatch.ambulanceId} reached ${dispatch.hospitalName} Stabilization Bay. Stabilizing patient before transfer to ${dispatch.stabilizationPlan.finalHospitalName}.`
                )
              );
            } else {
              nextEvents.unshift(
                makeEvent(
                  'dispatch',
                  `${dispatch.ambulanceId} arrived at ${dispatch.hospitalName} Emergency Bay. Reserved ${formatBedLabel(dispatch.requiredBedType)} bed ready.`
                )
              );
            }
          }
        } else {
          const remKm = haversineKm(nextLat, nextLng, targetLat, targetLng);
          const legEta = estimateRoadEtaSeconds(remKm);
          if (dispatch.phase === 'to_patient') {
            const leg2Km = haversineKm(
              dispatch.patientLat,
              dispatch.patientLng,
              dispatch.hospitalLat,
              dispatch.hospitalLng
            );
            nextEta = legEta + estimateRoadEtaSeconds(leg2Km);
          } else {
            nextEta = legEta;
          }
        }

        ambPositions.set(dispatch.ambulanceId, { lat: nextLat, lng: nextLng });

        return {
          ...dispatch,
          ambulanceLat: nextLat,
          ambulanceLng: nextLng,
          phase: nextPhase,
          etaSeconds: nextEta,
          routeProgress: nextRouteProgress,
          activeRouteCoords: nextActiveCoords,
          nextRouteCoords: nextPlannedCoords,
          stabilizationPlan: nextStabilizationPlan,
        };
      });

      const nextAmbulances = curr.ambulances.map((a) => {
        const pos = ambPositions.get(a.id);
        return pos ? { ...a, lat: pos.lat, lng: pos.lng } : a;
      });

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        ambulances: nextAmbulances,
        events: nextEvents.slice(0, 30),
      });
    }, 800);

    return () => window.clearInterval(interval);
  }, [publishState]);

  const runTriage = useCallback(
    async (
      symptoms: string,
      lat = DEFAULT_PATIENT_LOCATION.lat,
      lng = DEFAULT_PATIENT_LOCATION.lng
    ) => {
      const triage = await analyzeSymptomsWithAI(symptoms);
      const rankings = scoreHospitals(
        stateRef.current.hospitals,
        lat,
        lng,
        triage.requiredBedType,
        triage.requiredSpecialty
      );
      return { triage, rankings };
    },
    []
  );

  const hydrateRoadRoutesForDispatch = useCallback(
    (dispatch: ActiveDispatch) => {
      const dispatchId = dispatch.id;
      const hospId = dispatch.hospitalId;

      if (dispatch.phase === 'to_patient') {
        void Promise.all([
          fetchRoadRoute(
            dispatch.ambulanceLat,
            dispatch.ambulanceLng,
            dispatch.patientLat,
            dispatch.patientLng
          ),
          fetchRoadRoute(
            dispatch.patientLat,
            dispatch.patientLng,
            dispatch.hospitalLat,
            dispatch.hospitalLng
          ),
        ]).then(([leg1, leg2]) => {
          const latest = stateRef.current;
          const dispatches = getDispatches(latest);
          const cur = dispatches.find((d) => d.id === dispatchId);
          if (!cur || cur.hospitalId !== hospId) return;

          if (cur.phase === 'to_patient') {
            const sampled = samplePointAlongRoute(leg1.coordinates, cur.routeProgress ?? 0);
            const nextAmbs = latest.ambulances.map((a) =>
              a.id === cur.ambulanceId ? { ...a, lat: sampled.lat, lng: sampled.lng } : a
            );
            const updatedDispatches = dispatches.map((d) =>
              d.id === dispatchId
                ? {
                    ...cur,
                    ambulanceLat: sampled.lat,
                    ambulanceLng: sampled.lng,
                    activeRouteCoords: leg1.coordinates,
                    nextRouteCoords: leg2.coordinates,
                    isRoadRoute: leg1.isRoadRoute || leg2.isRoadRoute,
                  }
                : d
            );
            publishState({
              ...withSyncedDispatches(latest, updatedDispatches),
              ambulances: nextAmbs,
            });
          } else if (cur.phase === 'to_hospital') {
            const sampled = samplePointAlongRoute(leg2.coordinates, cur.routeProgress ?? 0);
            const nextAmbs = latest.ambulances.map((a) =>
              a.id === cur.ambulanceId ? { ...a, lat: sampled.lat, lng: sampled.lng } : a
            );
            const updatedDispatches = dispatches.map((d) =>
              d.id === dispatchId
                ? {
                    ...cur,
                    ambulanceLat: sampled.lat,
                    ambulanceLng: sampled.lng,
                    activeRouteCoords: leg2.coordinates,
                    nextRouteCoords: undefined,
                    isRoadRoute: leg2.isRoadRoute,
                  }
                : d
            );
            publishState({
              ...withSyncedDispatches(latest, updatedDispatches),
              ambulances: nextAmbs,
            });
          }
        });
      } else if (dispatch.phase === 'to_hospital') {
        void fetchRoadRoute(
          dispatch.ambulanceLat,
          dispatch.ambulanceLng,
          dispatch.hospitalLat,
          dispatch.hospitalLng
        ).then((leg) => {
          const latest = stateRef.current;
          const dispatches = getDispatches(latest);
          const cur = dispatches.find((d) => d.id === dispatchId);
          if (!cur || cur.hospitalId !== hospId || cur.phase !== 'to_hospital') return;

          const sampled = samplePointAlongRoute(leg.coordinates, cur.routeProgress ?? 0);
          const nextAmbs = latest.ambulances.map((a) =>
            a.id === cur.ambulanceId ? { ...a, lat: sampled.lat, lng: sampled.lng } : a
          );
          const updatedDispatches = dispatches.map((d) =>
            d.id === dispatchId
              ? {
                  ...cur,
                  ambulanceLat: sampled.lat,
                  ambulanceLng: sampled.lng,
                  activeRouteCoords: leg.coordinates,
                  nextRouteCoords: undefined,
                  isRoadRoute: leg.isRoadRoute,
                }
              : d
          );
          publishState({
            ...withSyncedDispatches(latest, updatedDispatches),
            ambulances: nextAmbs,
          });
        });
      }
    },
    [publishState]
  );

  const focusDispatch = useCallback(
    (dispatchId: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      if (!dispatches.some((d) => d.id === dispatchId)) return;
      publishState(withSyncedDispatches(curr, dispatches, dispatchId));
    },
    [publishState]
  );

  const dispatchAmbulance = useCallback(
    ({
      symptoms,
      triage,
      patientLat = DEFAULT_PATIENT_LOCATION.lat,
      patientLng = DEFAULT_PATIENT_LOCATION.lng,
      patientLabel = DEFAULT_PATIENT_LOCATION.label,
      preferredHospitalId,
      stabilizeFirst = false,
    }: {
      symptoms: string;
      triage: TriageResult;
      patientLat?: number;
      patientLng?: number;
      patientLabel?: string;
      preferredHospitalId?: string;
      stabilizeFirst?: boolean;
    }) => {
      const curr = stateRef.current;
      let dispatches = getDispatches(curr);
      let hospitals = curr.hospitals;
      let ambulances = curr.ambulances;

      const bedType = triage.requiredBedType;
      const rankings = scoreHospitals(
        hospitals,
        patientLat,
        patientLng,
        bedType,
        triage.requiredSpecialty
      );
      const eligible = rankings.filter((r) => !r.disqualified);
      if (eligible.length === 0) return null;

      let freeAmbs = ambulances.filter((a) => a.status === 'Available');

      // If all ambulances are occupied, check if an 'arrived' dispatch can release its unit
      if (freeAmbs.length === 0) {
        const completedDispatch = dispatches.find((d) => d.phase === 'arrived');
        if (completedDispatch) {
          hospitals = releaseHospitalLock(
            hospitals,
            completedDispatch.hospitalId,
            completedDispatch.requiredBedType,
            completedDispatch.bedLockActive
          );
          ambulances = ambulances.map((a) =>
            a.id === completedDispatch.ambulanceId ? { ...a, status: 'Available' as const } : a
          );
          dispatches = dispatches.filter((d) => d.id !== completedDispatch.id);
          freeAmbs = ambulances.filter((a) => a.status === 'Available');
        }
      }

      if (freeAmbs.length === 0) {
        return null;
      }

      const chosen =
        (preferredHospitalId && eligible.find((r) => r.hospitalId === preferredHospitalId)) ||
        eligible[0];

      const finalSpecialtyHosp = hospitals.find((h) => h.id === chosen.hospitalId)!;
      const nearestAny = stabilizeFirst
        ? findNearestStabilizationHospital(hospitals, patientLat, patientLng)
        : null;

      const useTwoStageStabilization =
        Boolean(stabilizeFirst && nearestAny && nearestAny.hospital.id !== finalSpecialtyHosp.id);

      const activeStageHosp = useTwoStageStabilization ? nearestAny!.hospital : finalSpecialtyHosp;
      const activeStageBedType = useTwoStageStabilization ? nearestAny!.bedType : bedType;

      // Pick nearest free ambulance
      const amb = [...freeAmbs].sort(
        (a, b) =>
          haversineKm(a.lat, a.lng, patientLat, patientLng) -
          haversineKm(b.lat, b.lng, patientLat, patientLng)
      )[0];

      // Auto Bed-Locking: lock 1 bed at immediate destination
      hospitals = lockHospitalBed(hospitals, activeStageHosp.id, activeStageBedType);
      ambulances = ambulances.map((a) =>
        a.id === amb.id ? { ...a, status: 'Dispatched' as const } : a
      );

      const stabilizationPlan: StabilizationPlan | null = useTwoStageStabilization
        ? {
            stage: 'to_stabilization',
            stabilizationHospitalId: activeStageHosp.id,
            stabilizationHospitalName: activeStageHosp.name,
            stabilizationBedType: activeStageBedType,
            finalHospitalId: finalSpecialtyHosp.id,
            finalHospitalName: finalSpecialtyHosp.name,
            finalScore: chosen.score,
            finalExplanation: chosen.explanation,
            reason: `Ultra-high-risk case! Routing first to nearest facility (${activeStageHosp.name}, ${nearestAny!.distanceKm} km) for immediate stabilization before transfer to ${finalSpecialtyHosp.name} (${chosen.score}/100).`,
          }
        : null;

      const newDispatch: ActiveDispatch = {
        id: `DSP-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 5)}`,
        ambulanceId: amb.id,
        driverName: amb.driverName,
        vehicleType: amb.vehicleType,
        hospitalId: activeStageHosp.id,
        hospitalName: activeStageHosp.name,
        hospitalLat: activeStageHosp.lat,
        hospitalLng: activeStageHosp.lng,
        patientLat,
        patientLng,
        patientLabel,
        ambulanceLat: amb.lat,
        ambulanceLng: amb.lng,
        symptoms,
        triage,
        requiredBedType: activeStageBedType,
        matchScore: useTwoStageStabilization ? 100 : chosen.score,
        matchExplanation: useTwoStageStabilization
          ? stabilizationPlan!.reason
          : chosen.explanation,
        phase: 'to_patient',
        etaSeconds: Math.max(45, chosen.etaMins * 60),
        routeProgress: 0,
        activeRouteCoords: [
          [amb.lat, amb.lng],
          [patientLat, patientLng],
        ],
        nextRouteCoords: [
          [patientLat, patientLng],
          [activeStageHosp.lat, activeStageHosp.lng],
        ],
        isRoadRoute: false,
        bedLockActive: true,
        bedLockConfirmed: false,
        rerouteAlert: null,
        roadblockAlert: null,
        breakdownAlert: null,
        stabilizationPlan,
        rerouteCount: 0,
        vitals: {
          bp: stabilizeFirst ? '82/54' : triage.severity === 'Critical' ? '152/96' : '134/86',
          spo2: stabilizeFirst
            ? 80
            : triage.requiredBedType === 'ventilator'
            ? 81
            : triage.severity === 'Critical'
            ? 89
            : 94,
          pulse: stabilizeFirst ? 136 : triage.severity === 'Critical' ? 118 : 96,
          consciousness: stabilizeFirst
            ? 'Unstable / Extreme Risk (Shock)'
            : triage.severity === 'Critical'
            ? 'Diaphoretic / Guarded'
            : 'Alert & Oriented',
          notes: `${triage.secondarySupport} initiated by EMS crew.`,
          updatedAt: new Date().toISOString(),
        },
        dispatchedAt: new Date().toISOString(),
      };

      const nextDispatches = [...dispatches, newDispatch];
      const evt = makeEvent(
        useTwoStageStabilization ? 'alert' : 'dispatch',
        useTwoStageStabilization
          ? `STABILIZE-FIRST PROTOCOL: ${amb.id} routing to nearest hospital ${activeStageHosp.name} (${nearestAny!.distanceKm} km) before specialty transfer to ${finalSpecialtyHosp.name}.`
          : `${amb.id} dispatched to ${activeStageHosp.name} (Score ${chosen.score}/100). 1 ${formatBedLabel(activeStageBedType)} bed auto-locked (${nextDispatches.length} active unit${nextDispatches.length > 1 ? 's' : ''}).`
      );

      publishState({
        ...withSyncedDispatches(curr, nextDispatches, newDispatch.id),
        hospitals,
        ambulances,
        selectedAdminHospitalId: activeStageHosp.id,
        events: [evt, ...curr.events].slice(0, 30),
      });

      soundEngine.unlock();
      soundEngine.playDispatchAlert();
      hydrateRoadRoutesForDispatch(newDispatch);

      return newDispatch;
    },
    [hydrateRoadRoutesForDispatch, publishState]
  );

  const updateHospitalBeds = useCallback(
    (hospitalId: string, bedType: BedType, delta: number) => {
      const curr = stateRef.current;
      const target = curr.hospitals.find((h) => h.id === hospitalId);
      if (!target) return;

      const updatedVal = Math.max(0, Math.min(target.totalBeds[bedType], target.beds[bedType] + delta));
      const hospitals = curr.hospitals.map((h) =>
        h.id === hospitalId ? { ...h, beds: { ...h.beds, [bedType]: updatedVal } } : h
      );

      let nextState: LifeRouteState = {
        ...curr,
        hospitals,
        events: [
          makeEvent('bed', `${target.name} ${formatBedLabel(bedType)} beds updated to ${updatedVal}.`),
          ...curr.events,
        ].slice(0, 30),
      };

      const reroutedIds: string[] = [];
      if (updatedVal === 0 && delta < 0) {
        const affected = getDispatches(nextState).filter(
          (d) =>
            d.hospitalId === hospitalId && d.requiredBedType === bedType && d.phase !== 'arrived'
        );
        for (const d of affected) {
          nextState = rerouteSingleDispatchOnBedZero(
            nextState,
            d.id,
            `${target.name} ${formatBedLabel(bedType)} bed inventory dropped to 0`
          );
          reroutedIds.push(d.id);
        }
      }

      publishState(nextState);
      if (reroutedIds.length > 0) {
        const latestDispatches = getDispatches(nextState);
        for (const id of reroutedIds) {
          const updated = latestDispatches.find((d) => d.id === id);
          if (updated) hydrateRoadRoutesForDispatch(updated);
        }
      }
    },
    [hydrateRoadRoutesForDispatch, publishState, rerouteSingleDispatchOnBedZero]
  );

  const updateVitals = useCallback(
    (vitals: Omit<PatientVitals, 'updatedAt'>, dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const target =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!target) return;

      const stampedVitals: PatientVitals = {
        ...vitals,
        updatedAt: new Date().toISOString(),
      };
      const nextDispatches = dispatches.map((d) =>
        d.id === target.id ? { ...d, vitals: stampedVitals } : d
      );

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        events: [
          makeEvent(
            'vitals',
            `${target.ambulanceId} streamed vitals: BP ${vitals.bp}, SpO2 ${vitals.spo2}%, HR ${vitals.pulse} bpm.`
          ),
          ...curr.events,
        ].slice(0, 30),
      });
    },
    [publishState]
  );

  const simulateTargetExhaustion = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const target =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!target) return;

      const { hospitalId, requiredBedType } = target;
      const targetHosp = curr.hospitals.find((h) => h.id === hospitalId);
      if (!targetHosp) return;

      const hospitals = curr.hospitals.map((h) =>
        h.id === hospitalId ? { ...h, beds: { ...h.beds, [requiredBedType]: 0 } } : h
      );
      const updatedState = rerouteSingleDispatchOnBedZero(
        { ...curr, hospitals },
        target.id,
        `Sudden mass-casualty surge depleted ${targetHosp.name} ${formatBedLabel(requiredBedType)} beds`
      );
      publishState(updatedState);
      const rerouted = getDispatches(updatedState).find((d) => d.id === target.id);
      if (rerouted) {
        hydrateRoadRoutesForDispatch(rerouted);
      }
    },
    [hydrateRoadRoutesForDispatch, publishState, rerouteSingleDispatchOnBedZero]
  );

  const simulateAmbulanceBreakdown = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const dispatch =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!dispatch || dispatch.phase === 'arrived') return;

      const failedId = dispatch.ambulanceId;
      const failLat = dispatch.ambulanceLat;
      const failLng = dispatch.ambulanceLng;

      const handoverLat = dispatch.phase === 'to_hospital' ? failLat : dispatch.patientLat;
      const handoverLng = dispatch.phase === 'to_hospital' ? failLng : dispatch.patientLng;
      const handoverLabel =
        dispatch.phase === 'to_hospital'
          ? `Breakdown Handover (${failedId})`
          : dispatch.patientLabel;

      const candidates = curr.ambulances.filter(
        (a) => a.id !== failedId && a.status === 'Available'
      );

      let backup: AmbulanceUnit;
      let ambulances: AmbulanceUnit[];

      if (candidates.length > 0) {
        backup = [...candidates].sort(
          (a, b) =>
            haversineKm(a.lat, a.lng, handoverLat, handoverLng) -
            haversineKm(b.lat, b.lng, handoverLat, handoverLng)
        )[0];
        ambulances = curr.ambulances.map((a) => {
          if (a.id === failedId) {
            return { ...a, lat: failLat, lng: failLng, status: 'Breakdown' as const };
          }
          if (a.id === backup.id) {
            return { ...a, status: 'Dispatched' as const };
          }
          return a;
        });
      } else {
        // All standard fleet units busy: mobilize reserve mutual-aid unit without disturbing parallel cases
        const reserveId = `AMB-40${curr.ambulances.length - 2}`;
        backup = {
          id: reserveId,
          driverName: 'Suresh Yadav (Reserve)',
          vehicleType: 'Mutual-Aid ALS Backup Unit',
          lat: handoverLat + 0.015,
          lng: handoverLng - 0.014,
          status: 'Dispatched',
          phone: '+91-98104-11409',
        };
        ambulances = [
          ...curr.ambulances.map((a) =>
            a.id === failedId
              ? { ...a, lat: failLat, lng: failLng, status: 'Breakdown' as const }
              : a
          ),
          backup,
        ];
      }

      const leg1Km = haversineKm(backup.lat, backup.lng, handoverLat, handoverLng);
      const leg2Km = haversineKm(handoverLat, handoverLng, dispatch.hospitalLat, dispatch.hospitalLng);
      const newEta = estimateRoadEtaSeconds(leg1Km) + estimateRoadEtaSeconds(leg2Km);

      const reason =
        dispatch.phase === 'to_hospital'
          ? `${failedId} suffered a mechanical breakdown mid-transit! Backup unit ${backup.id} auto-dispatched to handover point (${leg1Km} km away) to continue to ${dispatch.hospitalName}.`
          : `${failedId} suffered a breakdown en route to pickup! Backup unit ${backup.id} auto-dispatched (${leg1Km} km away).`;

      const nextDispatch: ActiveDispatch = {
        ...dispatch,
        ambulanceId: backup.id,
        driverName: backup.driverName,
        vehicleType: backup.vehicleType,
        ambulanceLat: backup.lat,
        ambulanceLng: backup.lng,
        patientLat: handoverLat,
        patientLng: handoverLng,
        patientLabel: handoverLabel,
        phase: 'to_patient',
        etaSeconds: newEta,
        routeProgress: 0,
        activeRouteCoords: [
          [backup.lat, backup.lng],
          [handoverLat, handoverLng],
        ],
        nextRouteCoords: [
          [handoverLat, handoverLng],
          [dispatch.hospitalLat, dispatch.hospitalLng],
        ],
        isRoadRoute: false,
        breakdownAlert: {
          id: `brk-${Date.now()}`,
          failedAmbulanceId: failedId,
          backupAmbulanceId: backup.id,
          reason,
          timestamp: new Date().toISOString(),
        },
      };

      const nextDispatches = dispatches.map((d) => (d.id === dispatch.id ? nextDispatch : d));

      soundEngine.unlock();
      soundEngine.playRerouteAlert();

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        ambulances,
        events: [
          makeEvent('alert', `VEHICLE BREAKDOWN HANDOVER: ${reason}`),
          ...curr.events,
        ].slice(0, 30),
      });

      hydrateRoadRoutesForDispatch(nextDispatch);
    },
    [hydrateRoadRoutesForDispatch, publishState]
  );

  const triggerNearestStabilization = useCallback(
    (customReason?: string, dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const dispatch =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!dispatch || dispatch.phase === 'arrived') return;

      const originLat =
        dispatch.phase === 'to_patient' ? dispatch.patientLat : dispatch.ambulanceLat;
      const originLng =
        dispatch.phase === 'to_patient' ? dispatch.patientLng : dispatch.ambulanceLng;

      let hospitals = releaseHospitalLock(
        curr.hospitals,
        dispatch.hospitalId,
        dispatch.requiredBedType,
        dispatch.bedLockActive
      );

      const nearest = findNearestStabilizationHospital(hospitals, originLat, originLng);
      if (!nearest) return;

      const specialtyRankings = scoreHospitals(
        hospitals,
        nearest.hospital.lat,
        nearest.hospital.lng,
        dispatch.triage.requiredBedType,
        dispatch.triage.requiredSpecialty,
        [nearest.hospital.id]
      );
      const bestFinal =
        specialtyRankings.find((r) => !r.disqualified) ??
        scoreHospitals(
          hospitals,
          nearest.hospital.lat,
          nearest.hospital.lng,
          dispatch.triage.requiredBedType,
          dispatch.triage.requiredSpecialty
        ).find((r) => !r.disqualified);

      const finalHosp =
        (bestFinal && hospitals.find((h) => h.id === bestFinal.hospitalId)) || nearest.hospital;

      hospitals = lockHospitalBed(hospitals, nearest.hospital.id, nearest.bedType);

      const reason =
        customReason ||
        `Case critical/unstable — diverting ${dispatch.ambulanceId} to physically closest hospital ${nearest.hospital.name} (${nearest.distanceKm} km) for immediate stabilization before transfer to ${finalHosp.name}.`;

      const plan: StabilizationPlan = {
        stage: 'to_stabilization',
        stabilizationHospitalId: nearest.hospital.id,
        stabilizationHospitalName: nearest.hospital.name,
        stabilizationBedType: nearest.bedType,
        finalHospitalId: finalHosp.id,
        finalHospitalName: finalHosp.name,
        finalScore: bestFinal?.score ?? dispatch.matchScore,
        finalExplanation: bestFinal?.explanation ?? dispatch.matchExplanation,
        reason,
      };

      const isPickupLeg = dispatch.phase === 'to_patient';
      const nextDispatch: ActiveDispatch = {
        ...dispatch,
        hospitalId: nearest.hospital.id,
        hospitalName: nearest.hospital.name,
        hospitalLat: nearest.hospital.lat,
        hospitalLng: nearest.hospital.lng,
        requiredBedType: nearest.bedType,
        matchScore: 100,
        matchExplanation: reason,
        routeProgress: isPickupLeg ? dispatch.routeProgress ?? 0 : 0,
        activeRouteCoords: isPickupLeg
          ? dispatch.activeRouteCoords
          : [
              [dispatch.ambulanceLat, dispatch.ambulanceLng],
              [nearest.hospital.lat, nearest.hospital.lng],
            ],
        nextRouteCoords: isPickupLeg
          ? [
              [dispatch.patientLat, dispatch.patientLng],
              [nearest.hospital.lat, nearest.hospital.lng],
            ]
          : undefined,
        bedLockActive: true,
        bedLockConfirmed: false,
        stabilizationPlan: plan,
        vitals: {
          ...dispatch.vitals,
          bp: '84/56',
          spo2: Math.min(dispatch.vitals.spo2, 81),
          pulse: Math.max(dispatch.vitals.pulse, 134),
          consciousness: 'Unstable / High-Risk Stabilization',
          updatedAt: new Date().toISOString(),
        },
      };

      const nextDispatches = dispatches.map((d) => (d.id === dispatch.id ? nextDispatch : d));

      soundEngine.unlock();
      soundEngine.playRerouteAlert();

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        hospitals,
        selectedAdminHospitalId: nearest.hospital.id,
        events: [makeEvent('alert', `STABILIZE-FIRST DIVERT: ${reason}`), ...curr.events].slice(
          0,
          30
        ),
      });

      hydrateRoadRoutesForDispatch(nextDispatch);
    },
    [hydrateRoadRoutesForDispatch, publishState]
  );

  const completeStabilizationTransfer = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const dispatch =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ??
        dispatches.find((d) => d.stabilizationPlan?.stage === 'at_stabilization');
      const plan = dispatch?.stabilizationPlan;
      if (!dispatch || !plan || plan.stage === 'transferring_to_specialty') return;

      let hospitals = releaseHospitalLock(
        curr.hospitals,
        dispatch.hospitalId,
        dispatch.requiredBedType,
        dispatch.bedLockActive
      );

      const requiredBed = dispatch.triage.requiredBedType;
      const rankings = scoreHospitals(
        hospitals,
        dispatch.hospitalLat,
        dispatch.hospitalLng,
        requiredBed,
        dispatch.triage.requiredSpecialty,
        [plan.stabilizationHospitalId]
      );
      const chosen =
        rankings.find((r) => !r.disqualified && r.hospitalId === plan.finalHospitalId) ??
        rankings.find((r) => !r.disqualified);

      const destHosp =
        (chosen && hospitals.find((h) => h.id === chosen.hospitalId)) ??
        hospitals.find((h) => h.id === plan.finalHospitalId) ??
        hospitals[0];

      hospitals = lockHospitalBed(hospitals, destHosp.id, requiredBed);

      const legKm = haversineKm(dispatch.hospitalLat, dispatch.hospitalLng, destHosp.lat, destHosp.lng);
      const transferEta = estimateRoadEtaSeconds(legKm);
      const explanation =
        chosen?.explanation ??
        `Patient stabilized at ${plan.stabilizationHospitalName}; transferring to ${destHosp.name} (${legKm} km).`;

      const nextDispatch: ActiveDispatch = {
        ...dispatch,
        hospitalId: destHosp.id,
        hospitalName: destHosp.name,
        hospitalLat: destHosp.lat,
        hospitalLng: destHosp.lng,
        requiredBedType: requiredBed,
        matchScore: chosen?.score ?? plan.finalScore,
        matchExplanation: explanation,
        phase: 'to_hospital',
        etaSeconds: transferEta,
        routeProgress: 0,
        activeRouteCoords: [
          [dispatch.ambulanceLat, dispatch.ambulanceLng],
          [destHosp.lat, destHosp.lng],
        ],
        nextRouteCoords: undefined,
        bedLockActive: true,
        bedLockConfirmed: false,
        stabilizationPlan: {
          ...plan,
          stage: 'transferring_to_specialty',
          finalHospitalId: destHosp.id,
          finalHospitalName: destHosp.name,
        },
        vitals: {
          ...dispatch.vitals,
          bp: '116/76',
          spo2: 95,
          pulse: 94,
          consciousness: 'Stabilized for Specialty Transfer',
          notes: `Stabilized at ${plan.stabilizationHospitalName}. En route to ${destHosp.name}.`,
          updatedAt: new Date().toISOString(),
        },
      };

      const nextDispatches = dispatches.map((d) => (d.id === dispatch.id ? nextDispatch : d));

      soundEngine.unlock();
      soundEngine.playDispatchAlert();

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        hospitals,
        selectedAdminHospitalId: destHosp.id,
        events: [
          makeEvent(
            'dispatch',
            `STABILIZED TRANSFER: ${dispatch.ambulanceId} departed ${plan.stabilizationHospitalName} → transferring to #1 Specialty Center ${destHosp.name} (1 ${formatBedLabel(requiredBed)} bed locked).`
          ),
          ...curr.events,
        ].slice(0, 30),
      });

      hydrateRoadRoutesForDispatch(nextDispatch);
    },
    [hydrateRoadRoutesForDispatch, publishState]
  );

  // Auto-advance EACH dispatch at 'at_stabilization' -> 'transferring_to_specialty' after 4.5s
  useEffect(() => {
    const dispatches = getDispatches(state);
    const activeIds = new Set(
      dispatches.filter((d) => d.stabilizationPlan?.stage === 'at_stabilization').map((d) => d.id)
    );

    // Clear timers for dispatches no longer at stabilization
    for (const [id, timer] of stabTimersRef.current.entries()) {
      if (!activeIds.has(id)) {
        window.clearTimeout(timer);
        stabTimersRef.current.delete(id);
      }
    }

    // Schedule timers for newly arrived stabilization dispatches
    for (const id of activeIds) {
      if (!stabTimersRef.current.has(id)) {
        const t = window.setTimeout(() => {
          stabTimersRef.current.delete(id);
          completeStabilizationTransfer(id);
        }, 4500);
        stabTimersRef.current.set(id, t);
      }
    }
  }, [state.activeDispatches, state.activeDispatch, completeStabilizationTransfer]);

  useEffect(() => {
    return () => {
      for (const t of stabTimersRef.current.values()) {
        window.clearTimeout(t);
      }
      stabTimersRef.current.clear();
    };
  }, []);

  const triggerRoadblockReroute = useCallback(
    async (params?: { dispatchId?: string; lat?: number; lng?: number; label?: string }) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const moving = dispatches.filter((d) => d.phase !== 'arrived');
      if (moving.length === 0) return;

      let jamLat = params?.lat;
      let jamLng = params?.lng;

      // Determine target dispatch if placing jam automatically ahead of ambulance
      const targetDispatch =
        (params?.dispatchId && moving.find((d) => d.id === params.dispatchId)) ||
        moving.find((d) => d.id === curr.focusedDispatchId) ||
        moving[0];

      if (jamLat === undefined || jamLng === undefined) {
        if (!targetDispatch) return;
        const targetLat =
          targetDispatch.phase === 'to_patient'
            ? targetDispatch.patientLat
            : targetDispatch.hospitalLat;
        const targetLng =
          targetDispatch.phase === 'to_patient'
            ? targetDispatch.patientLng
            : targetDispatch.hospitalLng;
        const coords: [number, number][] =
          targetDispatch.activeRouteCoords && targetDispatch.activeRouteCoords.length >= 2
            ? targetDispatch.activeRouteCoords
            : [
                [targetDispatch.ambulanceLat, targetDispatch.ambulanceLng],
                [targetLat, targetLng],
              ];
        const { remainingCoords } = samplePointAlongRoute(
          coords,
          targetDispatch.routeProgress ?? 0
        );
        const jamPoint = samplePointAlongRoute(remainingCoords, 0.45);
        jamLat = Math.round(jamPoint.lat * 10000) / 10000;
        jamLng = Math.round(jamPoint.lng * 10000) / 10000;
      }

      const jamLabel =
        params?.label || `Roadblock / Severe Jam (${jamLat.toFixed(3)}, ${jamLng.toFixed(3)})`;
      const newZone: RoadblockZone = {
        id: `jam-${Date.now()}`,
        lat: jamLat,
        lng: jamLng,
        radiusKm: 0.75,
        label: jamLabel,
        createdAt: new Date().toISOString(),
      };

      const nextRoadblocks = [...(curr.roadblocks ?? []), newZone].slice(-5);

      // Identify which moving dispatches cross near this jam (or the explicit target)
      const affectedDispatches = moving.filter((d) => {
        if (params?.lat === undefined && d.id === targetDispatch.id) return true;
        if (params?.dispatchId && d.id === params.dispatchId) return true;
        const tLat = d.phase === 'to_patient' ? d.patientLat : d.hospitalLat;
        const tLng = d.phase === 'to_patient' ? d.patientLng : d.hospitalLng;
        const coords: [number, number][] =
          d.activeRouteCoords && d.activeRouteCoords.length >= 2
            ? d.activeRouteCoords
            : [
                [d.ambulanceLat, d.ambulanceLng],
                [tLat, tLng],
              ];
        const { remainingCoords } = samplePointAlongRoute(coords, d.routeProgress ?? 0);
        return pointToPolylineDistanceKm(jamLat!, jamLng!, remainingCoords) <= 0.9;
      });

      // Publish roadblock marker immediately even if no route crosses it yet
      publishState({
        ...curr,
        roadblocks: nextRoadblocks,
        events:
          affectedDispatches.length === 0
            ? [
                makeEvent('info', `ROADBLOCK MARKED: ${jamLabel}. Active corridors clear.`),
                ...curr.events,
              ].slice(0, 30)
            : curr.events,
      });

      if (affectedDispatches.length === 0) return;

      // Compute OSRM alternate detours + check if switching hospital avoids heavy congestion
      const detourResults = await Promise.all(
        affectedDispatches.map(async (d) => {
          const toLat = d.phase === 'to_patient' ? d.patientLat : d.hospitalLat;
          const toLng = d.phase === 'to_patient' ? d.patientLng : d.hospitalLng;
          const detour = await fetchRoadDetourRoute(
            d.ambulanceLat,
            d.ambulanceLng,
            toLat,
            toLng,
            jamLat!,
            jamLng!
          );
          const detourEtaSec =
            detour.durationSeconds > 0
              ? Math.max(45, detour.durationSeconds)
              : estimateRoadEtaSeconds(detour.distanceKm);

          let switchCandidate: {
            hospital: Hospital;
            score: number;
            explanation: string;
            routeCoords: [number, number][];
            etaSec: number;
            isRoadRoute: boolean;
          } | null = null;

          if (d.phase === 'to_hospital' && !d.stabilizationPlan) {
            const alts = scoreHospitals(
              stateRef.current.hospitals,
              d.ambulanceLat,
              d.ambulanceLng,
              d.requiredBedType,
              d.triage.requiredSpecialty,
              [d.hospitalId]
            ).filter((r) => !r.disqualified);

            const altTop = alts[0];
            if (altTop) {
              const altHosp = stateRef.current.hospitals.find((h) => h.id === altTop.hospitalId);
              if (altHosp) {
                const directToAlt = await fetchRoadRoute(
                  d.ambulanceLat,
                  d.ambulanceLng,
                  altHosp.lat,
                  altHosp.lng
                );
                const jamDist = pointToPolylineDistanceKm(jamLat!, jamLng!, directToAlt.coordinates);
                const altEta =
                  directToAlt.durationSeconds > 0
                    ? Math.max(45, directToAlt.durationSeconds)
                    : estimateRoadEtaSeconds(altTop.distanceKm);
                if (jamDist > 0.7 && altEta + 60 < detourEtaSec) {
                  switchCandidate = {
                    hospital: altHosp,
                    score: altTop.score,
                    explanation: altTop.explanation,
                    routeCoords: directToAlt.coordinates,
                    etaSec: altEta,
                    isRoadRoute: directToAlt.isRoadRoute,
                  };
                }
              }
            }
          }

          return { dispatchId: d.id, detour, detourEtaSec, switchCandidate };
        })
      );

      const latest = stateRef.current;
      let nextHospitals = latest.hospitals;
      const latestDispatches = getDispatches(latest);
      const newEvents = [...latest.events];
      const byId = new Map(detourResults.map((r) => [r.dispatchId, r]));

      const updatedDispatches = latestDispatches.map((d) => {
        const res = byId.get(d.id);
        if (!res) return d;

        if (res.switchCandidate) {
          const sw = res.switchCandidate;
          const oldHospName = d.hospitalName;
          nextHospitals = releaseHospitalLock(
            nextHospitals,
            d.hospitalId,
            d.requiredBedType,
            d.bedLockActive
          );
          nextHospitals = lockHospitalBed(nextHospitals, sw.hospital.id, d.requiredBedType);

          const msg = `Roadblock bypassed! Switched ${d.ambulanceId} from congested route (${oldHospName}) to ${sw.hospital.name} (clear corridor, 1 ${formatBedLabel(d.requiredBedType)} bed locked).`;
          newEvents.unshift(makeEvent('reroute', `ROADBLOCK AUTO RE-ROUTE: ${msg}`));

          const alert: RoadblockAlert = {
            id: `rb-${Date.now()}-${d.ambulanceId}`,
            roadblockLabel: jamLabel,
            action: 'hospital_switch',
            fromHospital: oldHospName,
            toHospital: sw.hospital.name,
            extraDelaySec: 0,
            reason: msg,
            timestamp: new Date().toISOString(),
          };

          return {
            ...d,
            hospitalId: sw.hospital.id,
            hospitalName: sw.hospital.name,
            hospitalLat: sw.hospital.lat,
            hospitalLng: sw.hospital.lng,
            matchScore: sw.score,
            matchExplanation: sw.explanation,
            etaSeconds: sw.etaSec,
            routeProgress: 0,
            activeRouteCoords: sw.routeCoords,
            nextRouteCoords: undefined,
            isRoadRoute: sw.isRoadRoute,
            bedLockActive: true,
            bedLockConfirmed: false,
            rerouteCount: d.rerouteCount + 1,
            roadblockAlert: alert,
          };
        }

        const leg2Extra =
          d.phase === 'to_patient'
            ? estimateRoadEtaSeconds(
                haversineKm(d.patientLat, d.patientLng, d.hospitalLat, d.hospitalLng)
              )
            : 0;
        const msg = `${jamLabel} detected ahead of ${d.ambulanceId}! Calculated alternate jam-free corridor (${res.detour.distanceKm} km, ${res.detour.clearanceKm.toFixed(1)} km clearance from jam).`;
        newEvents.unshift(makeEvent('reroute', `ROADBLOCK DETOUR: ${msg}`));

        const alert: RoadblockAlert = {
          id: `rb-${Date.now()}-${d.ambulanceId}`,
          roadblockLabel: jamLabel,
          action: 'detour',
          fromHospital: d.hospitalName,
          toHospital: d.hospitalName,
          extraDelaySec: Math.max(0, res.detourEtaSec - d.etaSeconds),
          reason: msg,
          timestamp: new Date().toISOString(),
        };

        return {
          ...d,
          etaSeconds: res.detourEtaSec + leg2Extra,
          routeProgress: 0,
          activeRouteCoords: res.detour.coordinates,
          isRoadRoute: res.detour.isRoadRoute,
          rerouteCount: d.rerouteCount + 1,
          roadblockAlert: alert,
        };
      });

      soundEngine.unlock();
      soundEngine.playRerouteAlert();

      publishState({
        ...withSyncedDispatches(latest, updatedDispatches),
        hospitals: nextHospitals,
        events: newEvents.slice(0, 30),
      });
    },
    [publishState]
  );

  const clearRoadblocks = useCallback(() => {
    const curr = stateRef.current;
    const dispatches = getDispatches(curr).map((d) => ({ ...d, roadblockAlert: null }));
    publishState({
      ...withSyncedDispatches(curr, dispatches),
      roadblocks: [],
      events: [makeEvent('info', 'All traffic jam / roadblock alerts cleared.'), ...curr.events].slice(
        0,
        30
      ),
    });
  }, [publishState]);

  const confirmBedLock = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const target =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!target) return;

      const nextDispatches = dispatches.map((d) =>
        d.id === target.id ? { ...d, bedLockConfirmed: true } : d
      );

      publishState({
        ...withSyncedDispatches(curr, nextDispatches),
        events: [
          makeEvent(
            'admin',
            `${target.hospitalName} Trauma Desk confirmed ${formatBedLabel(target.requiredBedType)} bed lock for ${target.ambulanceId}.`
          ),
          ...curr.events,
        ].slice(0, 30),
      });
    },
    [publishState]
  );

  const markPatientAdmitted = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const dispatch =
        dispatches.find((d) => d.id === (dispatchId ?? curr.focusedDispatchId)) ?? dispatches[0];
      if (!dispatch) return;

      const bedType = dispatch.requiredBedType;
      const hospitals = curr.hospitals.map((h) => {
        if (h.id !== dispatch.hospitalId) return h;
        return {
          ...h,
          lockedBeds: {
            ...h.lockedBeds,
            [bedType]: Math.max(0, h.lockedBeds[bedType] - (dispatch.bedLockActive ? 1 : 0)),
          },
        };
      });

      const ambulances = curr.ambulances
        .filter((a) => !a.id.startsWith('AMB-40') || a.id !== dispatch.ambulanceId)
        .map((a) =>
          a.id === dispatch.ambulanceId ? { ...a, status: 'Available' as const } : a
        );

      const remainingDispatches = dispatches.filter((d) => d.id !== dispatch.id);
      const nextFocusedId =
        curr.focusedDispatchId === dispatch.id
          ? remainingDispatches[0]?.id ?? null
          : curr.focusedDispatchId;

      publishState({
        ...withSyncedDispatches(curr, remainingDispatches, nextFocusedId),
        hospitals,
        ambulances,
        events: [
          makeEvent(
            'admit',
            `Patient admitted to ${dispatch.hospitalName} (${formatBedLabel(bedType)}). ${dispatch.ambulanceId} returned to standby.`
          ),
          ...curr.events,
        ].slice(0, 30),
      });
    },
    [publishState]
  );

  const selectAdminHospital = useCallback(
    (hospitalId: string) => {
      publishState({
        ...stateRef.current,
        selectedAdminHospitalId: hospitalId,
      });
    },
    [publishState]
  );

  const dismissRerouteAlert = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const id = dispatchId ?? curr.focusedDispatchId ?? dispatches[0]?.id;
      if (!id) return;
      publishState(
        withSyncedDispatches(
          curr,
          dispatches.map((d) => (d.id === id ? { ...d, rerouteAlert: null } : d))
        )
      );
    },
    [publishState]
  );

  const dismissBreakdownAlert = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const id = dispatchId ?? curr.focusedDispatchId ?? dispatches[0]?.id;
      if (!id) return;
      publishState(
        withSyncedDispatches(
          curr,
          dispatches.map((d) => (d.id === id ? { ...d, breakdownAlert: null } : d))
        )
      );
    },
    [publishState]
  );

  const dismissRoadblockAlert = useCallback(
    (dispatchId?: string) => {
      const curr = stateRef.current;
      const dispatches = getDispatches(curr);
      const id = dispatchId ?? curr.focusedDispatchId ?? dispatches[0]?.id;
      if (!id) return;
      publishState(
        withSyncedDispatches(
          curr,
          dispatches.map((d) => (d.id === id ? { ...d, roadblockAlert: null } : d))
        )
      );
    },
    [publishState]
  );

  const clearDemoTimers = useCallback(() => {
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
  }, []);

  const stopLiveDemo = useCallback(() => {
    clearDemoTimers();
    setDemoStatus({ running: false, stepIndex: 0, totalSteps: 6, caption: '' });
  }, [clearDemoTimers]);

  const resetSystem = useCallback(() => {
    stopLiveDemo();
    soundEngine.stopSiren();
    publishState(createInitialState());
  }, [publishState, stopLiveDemo]);

  const startLiveDemo = useCallback(
    (onNavigate?: (path: string) => void) => {
      soundEngine.unlock();
      clearDemoTimers();
      const fresh = createInitialState();
      publishState(fresh);

      const cardiacPreset = EMERGENCY_PRESETS[0];

      setDemoStatus({
        running: true,
        stepIndex: 1,
        totalSteps: 6,
        caption: 'Step 1/6: Patient submits critical cardiac symptoms -> AI Triage analyzing...',
      });
      onNavigate?.('/');

      const t1 = window.setTimeout(async () => {
        const { triage } = await runTriage(cardiacPreset.symptoms);
        dispatchAmbulance({
          symptoms: cardiacPreset.symptoms,
          triage,
        });
        setDemoStatus({
          running: true,
          stepIndex: 2,
          totalSteps: 6,
          caption:
            'Step 2/6: AI selected #1 Yatharth Super Speciality (Score 95/100) & auto-locked 1 ICU bed for AMB-104.',
        });
      }, 1800);

      const t2 = window.setTimeout(() => {
        onNavigate?.('/ambulance');
        updateVitals({
          bp: '158/98',
          spo2: 86,
          pulse: 124,
          consciousness: 'Diaphoretic / Chest Pain 9/10',
          notes: 'Aspirin 325mg + IV Nitroglycerin started; ECG transmitted.',
        });
        setDemoStatus({
          running: true,
          stepIndex: 3,
          totalSteps: 6,
          caption:
            'Step 3/6: Paramedics stream live pre-arrival vitals (SpO2 86%, HR 124) & GPS en route.',
        });
      }, 4800);

      const t3 = window.setTimeout(() => {
        simulateTargetExhaustion();
        setDemoStatus({
          running: true,
          stepIndex: 4,
          totalSteps: 6,
          caption:
            'Step 4/6: ALERT! Yatharth ICU capacity hit 0 — Dynamic Auto Re-Routing diverted AMB-104 to Kailash Hospital!',
        });
      }, 8200);

      const t4 = window.setTimeout(() => {
        onNavigate?.('/admin');
        confirmBedLock();
        setDemoStatus({
          running: true,
          stepIndex: 5,
          totalSteps: 6,
          caption:
            'Step 5/6: Kailash Hospital Admin receives live vitals & confirms 1 ICU Bed Lock before arrival.',
        });
      }, 12200);

      const t5 = window.setTimeout(() => {
        const curr = stateRef.current;
        const dispatches = getDispatches(curr);
        if (dispatches.length > 0) {
          const targetId = curr.focusedDispatchId ?? dispatches[0].id;
          const updated = dispatches.map((d) =>
            d.id === targetId
              ? {
                  ...d,
                  phase: 'arrived' as const,
                  etaSeconds: 0,
                  ambulanceLat: d.hospitalLat,
                  ambulanceLng: d.hospitalLng,
                }
              : d
          );
          publishState(withSyncedDispatches(curr, updated));
        }
        setDemoStatus({
          running: true,
          stepIndex: 6,
          totalSteps: 6,
          caption:
            'Step 6/6: AMB-104 arrived at Kailash Hospital ER! Click "Mark Patient Admitted" or inspect dashboards.',
        });
      }, 15800);

      const t6 = window.setTimeout(() => {
        setDemoStatus({ running: false, stepIndex: 0, totalSteps: 6, caption: '' });
      }, 21000);

      demoTimersRef.current = [t1, t2, t3, t4, t5, t6];
    },
    [
      clearDemoTimers,
      confirmBedLock,
      dispatchAmbulance,
      publishState,
      runTriage,
      simulateTargetExhaustion,
      updateVitals,
    ]
  );

  useEffect(() => clearDemoTimers, [clearDemoTimers]);

  return (
    <LifeRouteContext.Provider
      value={{
        state,
        wsConnected,
        soundMuted,
        toggleSound,
        demoStatus,
        runTriage,
        dispatchAmbulance,
        focusDispatch,
        updateHospitalBeds,
        updateVitals,
        simulateTargetExhaustion,
        simulateAmbulanceBreakdown,
        triggerNearestStabilization,
        completeStabilizationTransfer,
        triggerRoadblockReroute,
        clearRoadblocks,
        confirmBedLock,
        markPatientAdmitted,
        selectAdminHospital,
        dismissRerouteAlert,
        dismissBreakdownAlert,
        dismissRoadblockAlert,
        resetSystem,
        startLiveDemo,
        stopLiveDemo,
      }}
    >
      {children}
    </LifeRouteContext.Provider>
  );
};

export function useLifeRoute(): LifeRouteContextValue {
  const ctx = useContext(LifeRouteContext);
  if (!ctx) throw new Error('useLifeRoute must be used inside LifeRouteProvider');
  return ctx;
}
