export type BedType = 'icu' | 'ventilator' | 'oxygen' | 'general';

export type Specialty = 'Cardiac' | 'Trauma' | 'Neuro' | 'Pediatric' | 'General';

export type SeverityLevel = 'Critical' | 'Urgent' | 'Moderate';

export type DispatchPhase = 'to_patient' | 'to_hospital' | 'arrived';

export interface BedCounts {
  icu: number;
  ventilator: number;
  oxygen: number;
  general: number;
}

export interface Hospital {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  phone: string;
  specialties: Specialty[];
  beds: BedCounts;
  totalBeds: BedCounts;
  lockedBeds: BedCounts;
  inflowRate: number;
}

export interface AmbulanceUnit {
  id: string;
  driverName: string;
  vehicleType: string;
  lat: number;
  lng: number;
  status: 'Available' | 'Dispatched' | 'Breakdown';
  phone: string;
}

export interface TriageResult {
  severity: SeverityLevel;
  requiredSpecialty: Specialty;
  requiredBedType: BedType;
  secondarySupport: string;
  clinicalSummary: string;
  source: string;
}

export interface HospitalScore {
  hospitalId: string;
  hospitalName: string;
  area: string;
  distanceKm: number;
  etaMins: number;
  availableRequiredBeds: number;
  specialtyMatch: boolean;
  score: number;
  disqualified: boolean;
  explanation: string;
  breakdown: {
    distanceScore: number;
    bedScore: number;
    specialtyScore: number;
  };
}

export interface PatientVitals {
  bp: string;
  spo2: number;
  pulse: number;
  consciousness: string;
  notes: string;
  updatedAt: string;
}

export interface RerouteAlert {
  id: string;
  fromHospital: string;
  toHospital: string;
  reason: string;
  timestamp: string;
}

export interface RoadblockZone {
  id: string;
  lat: number;
  lng: number;
  radiusKm: number;
  label: string;
  createdAt: string;
}

export interface RoadblockAlert {
  id: string;
  roadblockLabel: string;
  action: 'detour' | 'hospital_switch';
  fromHospital: string;
  toHospital: string;
  extraDelaySec: number;
  reason: string;
  timestamp: string;
}

export interface BreakdownAlert {
  id: string;
  failedAmbulanceId: string;
  backupAmbulanceId: string;
  reason: string;
  timestamp: string;
}

export interface StabilizationPlan {
  stage: 'to_stabilization' | 'at_stabilization' | 'transferring_to_specialty';
  stabilizationHospitalId: string;
  stabilizationHospitalName: string;
  stabilizationBedType: BedType;
  finalHospitalId: string;
  finalHospitalName: string;
  finalScore: number;
  finalExplanation: string;
  reason: string;
}

export interface ActiveDispatch {
  id: string;
  ambulanceId: string;
  driverName: string;
  vehicleType: string;
  hospitalId: string;
  hospitalName: string;
  hospitalLat: number;
  hospitalLng: number;
  patientLat: number;
  patientLng: number;
  patientLabel: string;
  ambulanceLat: number;
  ambulanceLng: number;
  symptoms: string;
  triage: TriageResult;
  requiredBedType: BedType;
  matchScore: number;
  matchExplanation: string;
  phase: DispatchPhase;
  etaSeconds: number;
  routeProgress?: number;
  activeRouteCoords?: [number, number][];
  nextRouteCoords?: [number, number][];
  isRoadRoute?: boolean;
  bedLockActive: boolean;
  bedLockConfirmed: boolean;
  rerouteAlert: RerouteAlert | null;
  roadblockAlert?: RoadblockAlert | null;
  breakdownAlert?: BreakdownAlert | null;
  stabilizationPlan?: StabilizationPlan | null;
  rerouteCount: number;
  vitals: PatientVitals;
  dispatchedAt: string;
}

export interface SystemEvent {
  id: string;
  timestamp: string;
  type: 'info' | 'dispatch' | 'reroute' | 'bed' | 'vitals' | 'admin' | 'admit' | 'alert';
  message: string;
}

export interface LifeRouteState {
  hospitals: Hospital[];
  ambulances: AmbulanceUnit[];
  activeDispatch: ActiveDispatch | null;
  activeDispatches?: ActiveDispatch[];
  focusedDispatchId?: string | null;
  roadblocks?: RoadblockZone[];
  events: SystemEvent[];
  selectedAdminHospitalId: string;
  updatedAt: string;
}
