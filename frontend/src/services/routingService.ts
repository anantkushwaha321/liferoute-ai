export interface RoadRoute {
  coordinates: [number, number][];
  distanceKm: number;
  durationSeconds: number;
  isRoadRoute: boolean;
}

const routeCache = new Map<string, RoadRoute>();
const inflightRequests = new Map<string, Promise<RoadRoute>>();

function routeKey(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
  return `${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
}

export function getCachedRoadRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): RoadRoute | null {
  return routeCache.get(routeKey(fromLat, fromLng, toLat, toLng)) ?? null;
}

export async function fetchRoadRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<RoadRoute> {
  const key = routeKey(fromLat, fromLng, toLat, toLng);
  const cached = routeCache.get(key);
  if (cached) return cached;

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const fallback: RoadRoute = {
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    distanceKm: 0,
    durationSeconds: 0,
    isRoadRoute: false,
  };

  const promise = (async (): Promise<RoadRoute> => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3500);
      const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
      const resp = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timer);

      if (!resp.ok) {
        routeCache.set(key, fallback);
        return fallback;
      }

      const data = await resp.json();
      const route = data?.routes?.[0];
      const rawCoords = route?.geometry?.coordinates as [number, number][] | undefined;
      if (!rawCoords || rawCoords.length < 2) {
        routeCache.set(key, fallback);
        return fallback;
      }

      const coords: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
      const result: RoadRoute = {
        coordinates: coords,
        distanceKm: Math.round(((route.distance ?? 0) / 1000) * 10) / 10,
        durationSeconds: Math.round(route.duration ?? 0),
        isRoadRoute: true,
      };
      routeCache.set(key, result);
      return result;
    } catch {
      return fallback;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

/**
 * Interpolates an exact position along a road polyline for progress in [0, 1],
 * and returns the remaining polyline coordinates ahead of that position.
 */
export function samplePointAlongRoute(
  coords: [number, number][],
  progress: number
): { lat: number; lng: number; remainingCoords: [number, number][] } {
  if (!coords || coords.length === 0) {
    return { lat: 28.481, lng: 77.508, remainingCoords: [] };
  }
  if (coords.length === 1) {
    return { lat: coords[0][0], lng: coords[0][1], remainingCoords: [coords[0]] };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) {
    return { lat: coords[0][0], lng: coords[0][1], remainingCoords: coords };
  }
  if (clamped >= 1) {
    const last = coords[coords.length - 1];
    return { lat: last[0], lng: last[1], remainingCoords: [last] };
  }

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const len = Math.hypot(coords[i + 1][0] - coords[i][0], coords[i + 1][1] - coords[i][1]);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen === 0) {
    return { lat: coords[0][0], lng: coords[0][1], remainingCoords: coords };
  }

  const targetDist = clamped * totalLen;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (acc + segLen >= targetDist && segLen > 0) {
      const localT = (targetDist - acc) / segLen;
      const lat = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * localT;
      const lng = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * localT;
      return {
        lat,
        lng,
        remainingCoords: [[lat, lng], ...coords.slice(i + 1)],
      };
    }
    acc += segLen;
  }

  const last = coords[coords.length - 1];
  return { lat: last[0], lng: last[1], remainingCoords: [last] };
}

function approxKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const meanLatRad = (((lat1 + lat2) / 2) * Math.PI) / 180;
  const dy = (lat2 - lat1) * 111.32;
  const dx = (lng2 - lng1) * 111.32 * Math.cos(meanLatRad);
  return Math.hypot(dx, dy);
}

/**
 * Computes minimum distance (km) from a point to any vertex/segment along a polyline.
 */
export function pointToPolylineDistanceKm(
  lat: number,
  lng: number,
  coords: [number, number][]
): number {
  if (!coords || coords.length === 0) return Infinity;
  if (coords.length === 1) return approxKm(lat, lng, coords[0][0], coords[0][1]);

  let minKm = Infinity;
  const meanLatRad = (lat * Math.PI) / 180;
  const cosLat = Math.cos(meanLatRad);

  for (let i = 0; i < coords.length - 1; i++) {
    const [aLat, aLng] = coords[i];
    const [bLat, bLng] = coords[i + 1];
    const ax = (aLng - lng) * 111.32 * cosLat;
    const ay = (aLat - lat) * 111.32;
    const bx = (bLng - lng) * 111.32 * cosLat;
    const by = (bLat - lat) * 111.32;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const dist = Math.hypot(px, py);
    if (dist < minKm) minKm = dist;
  }
  return minKm;
}

async function fetchOsrmViaWaypoint(
  fromLat: number,
  fromLng: number,
  viaLat: number,
  viaLng: number,
  toLat: number,
  toLng: number
): Promise<RoadRoute> {
  const fallback: RoadRoute = {
    coordinates: [
      [fromLat, fromLng],
      [viaLat, viaLng],
      [toLat, toLng],
    ],
    distanceKm:
      Math.round((approxKm(fromLat, fromLng, viaLat, viaLng) + approxKm(viaLat, viaLng, toLat, toLng)) * 10) /
      10,
    durationSeconds: 0,
    isRoadRoute: false,
  };

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${viaLng},${viaLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const resp = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);

    if (!resp.ok) return fallback;
    const data = await resp.json();
    const route = data?.routes?.[0];
    const rawCoords = route?.geometry?.coordinates as [number, number][] | undefined;
    if (!rawCoords || rawCoords.length < 2) return fallback;

    return {
      coordinates: rawCoords.map(([lng, lat]) => [lat, lng]),
      distanceKm: Math.round(((route.distance ?? 0) / 1000) * 10) / 10,
      durationSeconds: Math.round(route.duration ?? 0),
      isRoadRoute: true,
    };
  } catch {
    return fallback;
  }
}

/**
 * Computes an alternate OSRM road route avoiding a blocked/jammed coordinate
 * by sampling perpendicular left/right corridor detour waypoints at multiple offsets.
 */
export async function fetchRoadDetourRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  avoidLat: number,
  avoidLng: number
): Promise<RoadRoute & { clearanceKm: number }> {
  const dLat = toLat - fromLat;
  const dLng = toLng - fromLng;
  const len = Math.hypot(dLat, dLng) || 0.01;
  const unitPerpLat = -dLng / len;
  const unitPerpLng = dLat / len;

  const candidates = [0.016, 0.028].flatMap((offsetDeg) => [
    {
      viaLat: avoidLat + unitPerpLat * offsetDeg,
      viaLng: avoidLng + unitPerpLng * offsetDeg,
    },
    {
      viaLat: avoidLat - unitPerpLat * offsetDeg,
      viaLng: avoidLng - unitPerpLng * offsetDeg,
    },
  ]);

  const routes = await Promise.all(
    candidates.map(async (c) => {
      const r = await fetchOsrmViaWaypoint(fromLat, fromLng, c.viaLat, c.viaLng, toLat, toLng);
      const clearanceKm = pointToPolylineDistanceKm(avoidLat, avoidLng, r.coordinates);
      return { ...r, clearanceKm };
    })
  );

  // Pick shortest valid OSRM route that cleanly stays away from the jammed coordinate
  const clearRoadRoutes = routes
    .filter((r) => r.isRoadRoute && r.clearanceKm >= 0.4)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  if (clearRoadRoutes.length > 0) {
    return clearRoadRoutes[0];
  }

  // Otherwise pick any OSRM route with max clearance, or fallback bypass arc away from jam
  const maxClearance = [...routes].sort((a, b) => b.clearanceKm - a.clearanceKm)[0];
  if (maxClearance && maxClearance.clearanceKm >= 0.4) {
    return maxClearance;
  }

  // Smooth bypass curve if highway snaps back over jammed point
  const arcOffset = 0.016;
  const wp1: [number, number] = [
    avoidLat + unitPerpLat * arcOffset - (dLat / len) * 0.008,
    avoidLng + unitPerpLng * arcOffset - (dLng / len) * 0.008,
  ];
  const wp2: [number, number] = [
    avoidLat + unitPerpLat * arcOffset + (dLat / len) * 0.008,
    avoidLng + unitPerpLng * arcOffset + (dLng / len) * 0.008,
  ];
  const coords: [number, number][] = [[fromLat, fromLng], wp1, wp2, [toLat, toLng]];
  const arcDist =
    Math.round(
      (approxKm(fromLat, fromLng, wp1[0], wp1[1]) +
        approxKm(wp1[0], wp1[1], wp2[0], wp2[1]) +
        approxKm(wp2[0], wp2[1], toLat, toLng)) *
        10
    ) / 10;

  return {
    coordinates: coords,
    distanceKm: arcDist,
    durationSeconds: 0,
    isRoadRoute: false,
    clearanceKm: pointToPolylineDistanceKm(avoidLat, avoidLng, coords),
  };
}
