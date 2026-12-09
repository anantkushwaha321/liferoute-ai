import { BedType, Hospital, HospitalScore, Specialty, TriageResult } from '../types';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 10) / 10;
}

/**
 * Computes realistic urban emergency road ETA in seconds for a given distance (km).
 * Assumes ~30 km/h average urban speed + 30s signal/junction buffer when dist > 0.
 */
export function estimateRoadEtaSeconds(distanceKm: number): number {
  if (distanceKm <= 0.05) return 0;
  return Math.max(25, Math.round((distanceKm / 30) * 3600 + 30));
}

export function formatEtaClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatBedLabel(bedType: BedType): string {
  switch (bedType) {
    case 'icu':
      return 'ICU';
    case 'ventilator':
      return 'Ventilator';
    case 'oxygen':
      return 'Oxygen';
    case 'general':
      return 'General';
  }
}

export function deterministicTriage(symptoms: string): TriageResult {
  const text = symptoms.toLowerCase();

  if (
    text.includes('chest pain') ||
    text.includes('cardiac') ||
    text.includes('heart') ||
    text.includes('angina') ||
    text.includes('left arm') ||
    text.includes('palpitation')
  ) {
    return {
      severity: 'Critical',
      requiredSpecialty: 'Cardiac',
      requiredBedType: 'icu',
      secondarySupport: 'Ventilator standby + 24/7 Cath-Lab',
      clinicalSummary:
        'Suspected acute coronary syndrome / cardiac emergency requiring immediate monitored Cardiac ICU bed.',
      source: 'Clinical Triage Protocol',
    };
  }

  if (
    text.includes('stroke') ||
    text.includes('paralysis') ||
    text.includes('slurred') ||
    text.includes('seizure') ||
    text.includes('head injury') ||
    text.includes('neuro') ||
    text.includes('unconscious')
  ) {
    return {
      severity: 'Critical',
      requiredSpecialty: 'Neuro',
      requiredBedType: 'icu',
      secondarySupport: 'CT Stroke Pathway + Neuro ICU',
      clinicalSummary:
        'Acute neurological deficit or cranial trauma requiring rapid neuroimaging and Neuro ICU care.',
      source: 'Clinical Triage Protocol',
    };
  }

  if (
    text.includes('accident') ||
    text.includes('trauma') ||
    text.includes('bleeding') ||
    text.includes('fracture') ||
    text.includes('crash') ||
    text.includes('burn')
  ) {
    return {
      severity: 'Critical',
      requiredSpecialty: 'Trauma',
      requiredBedType: 'icu',
      secondarySupport: 'Trauma Resuscitation Bay + Blood Bank',
      clinicalSummary:
        'High-impact polytrauma requiring immediate surgical stabilization and Trauma ICU bed.',
      source: 'Clinical Triage Protocol',
    };
  }

  if (
    text.includes('ventilator') ||
    text.includes('not breathing') ||
    text.includes('respiratory failure') ||
    text.includes('intubat') ||
    text.includes('spo2 7') ||
    text.includes('copd')
  ) {
    return {
      severity: 'Critical',
      requiredSpecialty: 'General',
      requiredBedType: 'ventilator',
      secondarySupport: 'Mechanical Ventilation + ABG Monitoring',
      clinicalSummary:
        'Severe respiratory compromise requiring immediate mechanical ventilator-equipped ICU bed.',
      source: 'Clinical Triage Protocol',
    };
  }

  if (
    text.includes('child') ||
    text.includes('infant') ||
    text.includes('baby') ||
    text.includes('pediatric') ||
    text.includes('year-old')
  ) {
    return {
      severity: 'Urgent',
      requiredSpecialty: 'Pediatric',
      requiredBedType: 'oxygen',
      secondarySupport: 'Pediatric High-Flow Nasal Cannula',
      clinicalSummary:
        'Pediatric acute respiratory distress requiring specialized pediatric team and Oxygen bed.',
      source: 'Clinical Triage Protocol',
    };
  }

  if (
    text.includes('breath') ||
    text.includes('spo2') ||
    text.includes('oxygen') ||
    text.includes('asthma') ||
    text.includes('pneumonia')
  ) {
    return {
      severity: 'Urgent',
      requiredSpecialty: 'General',
      requiredBedType: 'oxygen',
      secondarySupport: 'Supplemental O2 + Continuous SpO2',
      clinicalSummary:
        'Moderate-to-severe hypoxemia requiring immediate Oxygen-supported hospital bed.',
      source: 'Clinical Triage Protocol',
    };
  }

  return {
    severity: 'Moderate',
    requiredSpecialty: 'General',
    requiredBedType: 'general',
    secondarySupport: 'ER Observation & Diagnostics',
    clinicalSummary:
      'Stable acute presentation suitable for rapid General emergency bed evaluation.',
    source: 'Clinical Triage Protocol',
  };
}

let backendTriageSkipUntil = 0;

/**
 * Calls optional Gemini API (via VITE_GEMINI_API_KEY or backend /api/triage),
 * gracefully falling back to deterministic clinical protocol if unavailable.
 */
export async function analyzeSymptomsWithAI(symptoms: string): Promise<TriageResult> {
  if (Date.now() > backendTriageSkipUntil) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const resp = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symptoms }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.triage?.requiredBedType) {
          return data.triage as TriageResult;
        }
      } else {
        backendTriageSkipUntil = Date.now() + 120_000;
      }
    } catch {
      backendTriageSkipUntil = Date.now() + 120_000;
    }
  }

  const apiKey = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
  if (apiKey && apiKey.trim().length > 0) {
    try {
      const prompt = `You are an emergency medical triage AI. Analyze the patient symptoms and return ONLY valid JSON with exact keys:
{"severity":"Critical|Urgent|Moderate","requiredSpecialty":"Cardiac|Trauma|Neuro|Pediatric|General","requiredBedType":"icu|ventilator|oxygen|general","secondarySupport":"short string","clinicalSummary":"one concise clinical sentence"}
Symptoms: ${symptoms}`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
        }
      );

      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (['icu', 'ventilator', 'oxygen', 'general'].includes(parsed.requiredBedType)) {
            return {
              ...parsed,
              source: 'Gemini 2.5 Flash AI',
            } as TriageResult;
          }
        }
      }
    } catch {
      // Fallback cleanly below
    }
  }

  return deterministicTriage(symptoms);
}

/**
 * Golden-Hour Match Score (0–100):
 * - Travel Time / Distance: 40% weight
 * - Availability of exact required bed type: 35% weight (0 beds => disqualified)
 * - Specialty match with AI-triaged symptoms: 25% weight
 */
export function scoreHospitals(
  hospitals: Hospital[],
  originLat: number,
  originLng: number,
  requiredBedType: BedType,
  requiredSpecialty: Specialty,
  excludeHospitalIds: string[] = []
): HospitalScore[] {
  const excluded = new Set(excludeHospitalIds);

  const results: HospitalScore[] = hospitals.map((hosp) => {
    const distanceKm = haversineKm(originLat, originLng, hosp.lat, hosp.lng);
    const etaMins = Math.max(3, Math.round((distanceKm / 30) * 60 + 2));
    const avail = hosp.beds[requiredBedType] ?? 0;
    const specialtyMatch = hosp.specialties.includes(requiredSpecialty);
    const disqualified = excluded.has(hosp.id) || avail <= 0;

    if (disqualified) {
      return {
        hospitalId: hosp.id,
        hospitalName: hosp.name,
        area: hosp.area,
        distanceKm,
        etaMins,
        availableRequiredBeds: avail,
        specialtyMatch,
        score: 0,
        disqualified: true,
        explanation:
          avail <= 0
            ? `Disqualified — 0 ${formatBedLabel(requiredBedType)} beds available`
            : `Excluded during active re-route`,
        breakdown: {
          distanceScore: 0,
          bedScore: 0,
          specialtyScore: 0,
        },
      };
    }

    const distanceScore = Math.round(Math.max(0, 1 - Math.min(distanceKm, 25) / 25) * 40 * 10) / 10;
    const availRatio = Math.min(avail, 6) / 6;
    const bedScore = Math.round((0.35 + 0.65 * availRatio) * 35 * 10) / 10;
    const specialtyScore = specialtyMatch ? 25 : hosp.specialties.includes('General') ? 12 : 5;

    const totalScore = Math.min(100, Math.round(distanceScore + bedScore + specialtyScore));
    const bedLabel = formatBedLabel(requiredBedType);
    const specTag = specialtyMatch ? `${requiredSpecialty} ` : '';

    return {
      hospitalId: hosp.id,
      hospitalName: hosp.name,
      area: hosp.area,
      distanceKm,
      etaMins,
      availableRequiredBeds: avail,
      specialtyMatch,
      score: totalScore,
      disqualified: false,
      explanation: `Selected ${hosp.name} (Score: ${totalScore}/100) — ${distanceKm} km away, ${avail} ${specTag}${bedLabel} bed${avail === 1 ? '' : 's'} open, ETA ${etaMins} mins`,
      breakdown: {
        distanceScore: Math.round(distanceScore),
        bedScore: Math.round(bedScore),
        specialtyScore,
      },
    };
  });

  results.sort((a, b) => {
    if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    return a.distanceKm - b.distanceKm;
  });

  return results;
}
