import { AmbulanceUnit, Hospital, LifeRouteState } from '../types';

export const DEFAULT_PATIENT_LOCATION = {
  lat: 28.4810,
  lng: 77.5080,
  label: 'Sector Alpha II, Greater Noida',
};

export const EMERGENCY_PRESETS = [
  {
    id: 'cardiac',
    label: 'Cardiac Arrest / Chest Pain',
    symptoms: 'Severe chest pain radiating to left arm, shortness of breath, diaphoresis, age 58',
    badge: 'CRITICAL • CARDIAC ICU',
  },
  {
    id: 'trauma',
    label: 'Road Trauma / Head Injury',
    symptoms: 'High-speed highway accident, suspected head injury, active bleeding, GCS 11',
    badge: 'CRITICAL • TRAUMA ICU',
  },
  {
    id: 'stroke',
    label: 'Acute Stroke / Neuro',
    symptoms: 'Sudden slurred speech, left-sided facial droop and arm weakness, BP 190/110',
    badge: 'CRITICAL • NEURO ICU',
  },
  {
    id: 'respiratory',
    label: 'Severe Respiratory Failure',
    symptoms: 'Severe shortness of breath, SpO2 78%, unable to speak full sentences, COPD flare',
    badge: 'CRITICAL • VENTILATOR',
  },
  {
    id: 'pediatric',
    label: 'Pediatric Distress',
    symptoms: '4-year-old child with high fever, wheezing, rapid breathing, SpO2 90%',
    badge: 'URGENT • PEDIATRIC O2',
  },
];

export function createInitialHospitals(): Hospital[] {
  return [
    {
      id: 'hosp-yatharth',
      name: 'Yatharth Super Speciality Hospital',
      area: 'Omega I, Greater Noida',
      lat: 28.4622,
      lng: 77.5152,
      phone: '+91-120-2345600',
      specialties: ['Cardiac', 'Neuro', 'Trauma', 'Pediatric'],
      beds: { icu: 5, ventilator: 4, oxygen: 11, general: 19 },
      totalBeds: { icu: 24, ventilator: 16, oxygen: 40, general: 75 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 3.1,
    },
    {
      id: 'hosp-kailash',
      name: 'Kailash Hospital',
      area: 'Knowledge Park I, Greater Noida',
      lat: 28.4706,
      lng: 77.5038,
      phone: '+91-120-2327777',
      specialties: ['Cardiac', 'Trauma', 'General'],
      beds: { icu: 2, ventilator: 1, oxygen: 6, general: 12 },
      totalBeds: { icu: 16, ventilator: 10, oxygen: 30, general: 55 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 4.8,
    },
    {
      id: 'hosp-sharda',
      name: 'Sharda Hospital',
      area: 'Knowledge Park III, Greater Noida',
      lat: 28.4728,
      lng: 77.4820,
      phone: '+91-120-2329700',
      specialties: ['Trauma', 'General', 'Cardiac', 'Neuro'],
      beds: { icu: 0, ventilator: 2, oxygen: 8, general: 14 },
      totalBeds: { icu: 18, ventilator: 12, oxygen: 35, general: 60 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 4.5,
    },
    {
      id: 'hosp-gims',
      name: 'GIMS Medical Sciences',
      area: 'Kasna, Greater Noida',
      lat: 28.4368,
      lng: 77.5343,
      phone: '+91-120-2341738',
      specialties: ['General', 'Trauma', 'Pediatric'],
      beds: { icu: 4, ventilator: 3, oxygen: 14, general: 26 },
      totalBeds: { icu: 20, ventilator: 12, oxygen: 50, general: 90 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 2.9,
    },
    {
      id: 'hosp-felix',
      name: 'Felix Hospital',
      area: 'Sector 137, Noida',
      lat: 28.5082,
      lng: 77.4095,
      phone: '+91-120-7184400',
      specialties: ['General', 'Pediatric', 'Cardiac'],
      beds: { icu: 2, ventilator: 1, oxygen: 7, general: 18 },
      totalBeds: { icu: 12, ventilator: 8, oxygen: 28, general: 50 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 3.7,
    },
    {
      id: 'hosp-jaypee',
      name: 'Jaypee Hospital',
      area: 'Sector 128, Noida',
      lat: 28.5158,
      lng: 77.3724,
      phone: '+91-120-4122222',
      specialties: ['Cardiac', 'Neuro', 'Trauma', 'Pediatric'],
      beds: { icu: 6, ventilator: 5, oxygen: 15, general: 22 },
      totalBeds: { icu: 30, ventilator: 20, oxygen: 48, general: 85 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 3.4,
    },
    {
      id: 'hosp-fortis',
      name: 'Fortis Hospital Noida',
      area: 'Sector 62, Noida',
      lat: 28.6186,
      lng: 77.3726,
      phone: '+91-120-4300222',
      specialties: ['Cardiac', 'Neuro', 'Trauma'],
      beds: { icu: 4, ventilator: 4, oxygen: 9, general: 16 },
      totalBeds: { icu: 28, ventilator: 18, oxygen: 40, general: 70 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 5.0,
    },
    {
      id: 'hosp-max',
      name: 'Max Super Speciality Hospital',
      area: 'Vaishali, Delhi NCR',
      lat: 28.6416,
      lng: 77.3338,
      phone: '+91-120-4188000',
      specialties: ['Cardiac', 'Neuro', 'Trauma', 'Pediatric'],
      beds: { icu: 7, ventilator: 5, oxygen: 12, general: 20 },
      totalBeds: { icu: 32, ventilator: 22, oxygen: 45, general: 80 },
      lockedBeds: { icu: 0, ventilator: 0, oxygen: 0, general: 0 },
      inflowRate: 4.1,
    },
  ];
}

export function createInitialAmbulances(): AmbulanceUnit[] {
  return [
    {
      id: 'AMB-104',
      driverName: 'Rakesh Sharma',
      vehicleType: 'ALS Cardiac ICU Unit',
      lat: 28.4945,
      lng: 77.4985,
      status: 'Available',
      phone: '+91-98104-11204',
    },
    {
      id: 'AMB-208',
      driverName: 'Vikram Singh',
      vehicleType: 'ALS Trauma & Neuro Unit',
      lat: 28.4515,
      lng: 77.5285,
      status: 'Available',
      phone: '+91-98104-11208',
    },
    {
      id: 'AMB-312',
      driverName: 'Anil Verma',
      vehicleType: 'BLS Oxygen Support Unit',
      lat: 28.5015,
      lng: 77.4360,
      status: 'Available',
      phone: '+91-98104-11312',
    },
  ];
}

export function createInitialState(): LifeRouteState {
  return {
    hospitals: createInitialHospitals(),
    ambulances: createInitialAmbulances(),
    activeDispatch: null,
    activeDispatches: [],
    focusedDispatchId: null,
    roadblocks: [],
    events: [
      {
        id: 'evt-init',
        timestamp: new Date().toISOString(),
        type: 'info',
        message: 'LifeRoute AI command grid initialized across 8 Greater Noida / Delhi NCR hospitals.',
      },
    ],
    selectedAdminHospitalId: 'hosp-yatharth',
    updatedAt: new Date().toISOString(),
  };
}
