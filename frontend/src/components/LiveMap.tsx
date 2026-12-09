import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, ArrowRight, Construction, Lock, ShieldCheck, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ActiveDispatch, AmbulanceUnit, BedType, Hospital, RoadblockZone } from '../types';
import {
  estimateRoadEtaSeconds,
  formatBedLabel,
  formatEtaClock,
  haversineKm,
} from '../services/aiEngine';
import { samplePointAlongRoute } from '../services/routingService';

interface LiveMapProps {
  hospitals: Hospital[];
  ambulances: AmbulanceUnit[];
  activeDispatch: ActiveDispatch | null;
  activeDispatches?: ActiveDispatch[];
  roadblocks?: RoadblockZone[];
  patientLocation: { lat: number; lng: number; label: string };
  focusBedType?: BedType;
  highlightedHospitalId?: string | null;
  onSelectHospital?: (hospitalId: string) => void;
  onFocusDispatch?: (dispatchId: string) => void;
  onMapClickLocation?: (lat: number, lng: number) => void;
  onReportRoadblock?: (lat: number, lng: number) => void;
  onClearRoadblocks?: () => void;
  heightClass?: string;
  showFleetOverlay?: boolean;
  showBottomDispatchCard?: boolean;
}

const DISPATCH_ACCENTS = ['#DC2626', '#7C3AED', '#0D9488', '#EA580C'];

function getBedRingColor(count: number): { ring: string; text: string; label: string } {
  if (count >= 3) return { ring: '#059669', text: '#059669', label: 'Available' };
  if (count >= 1) return { ring: '#D97706', text: '#D97706', label: 'Filling Fast' };
  return { ring: '#DC2626', text: '#DC2626', label: 'Full' };
}

function buildAmbulanceIcon(
  amb: AmbulanceUnit,
  isFocused: boolean,
  isDispatched: boolean,
  accentHex = '#DC2626'
): L.DivIcon {
  const isBroken = amb.status === 'Breakdown';
  const bg = isBroken ? '#FFFBEB' : isFocused ? accentHex : isDispatched ? '#0F172A' : '#FFFFFF';
  const fg = isBroken ? '#B45309' : isFocused || isDispatched ? '#FFFFFF' : '#0F172A';
  const border = isBroken ? '#D97706' : isFocused ? '#FFFFFF' : isDispatched ? accentHex : '#DC2626';

  return L.divIcon({
    className: 'custom-ambulance-pin',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;">
        ${
          isDispatched
            ? `<div class="patient-radar-ring" style="position:absolute;width:${isFocused ? 44 : 36}px;height:${isFocused ? 44 : 36}px;border-radius:9999px;background:rgba(220,38,38,0.18);border:1.5px solid ${accentHex};"></div>`
            : ''
        }
        <div style="
          background:${bg};
          color:${fg};
          border:2px solid ${border};
          box-shadow:0 4px 12px rgba(15,23,42,0.22);
          border-radius:9999px;
          padding:3px 8px;
          font-size:10.5px;
          font-weight:700;
          font-family:'JetBrains Mono',monospace;
          white-space:nowrap;
          display:flex;
          align-items:center;
          gap:4px;
        ">
          ${
            isBroken
              ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
              : '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10 17h4V5H2v12h3m15 0h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>'
          }
          <span>${isBroken ? `${amb.id} DOWN` : amb.id}</span>
        </div>
      </div>
    `,
    iconSize: [112, 26],
    iconAnchor: [56, 13],
  });
}

export const LiveMap: React.FC<LiveMapProps> = ({
  hospitals,
  ambulances,
  activeDispatch,
  activeDispatches,
  roadblocks = [],
  patientLocation,
  focusBedType = 'icu',
  highlightedHospitalId,
  onSelectHospital,
  onFocusDispatch,
  onMapClickLocation,
  onReportRoadblock,
  onClearRoadblocks,
  heightClass = 'h-full',
  showFleetOverlay = true,
  showBottomDispatchCard = true,
}) => {
  const navigate = useNavigate();
  const [markRoadblockMode, setMarkRoadblockMode] = useState(false);

  const dispatches =
    activeDispatches && activeDispatches.length > 0
      ? activeDispatches
      : activeDispatch
      ? [activeDispatch]
      : [];
  const focusedDispatch = activeDispatch ?? dispatches[0] ?? null;
  const hasMovingDispatch = dispatches.some((d) => d.phase !== 'arrived');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const staticLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const ambulanceLayerRef = useRef<L.LayerGroup | null>(null);
  const ambulanceMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const ambulanceActiveRef = useRef<Map<string, string>>(new Map());
  const lastFittedTargetRef = useRef<string>('init');

  const mapClickRef = useRef(onMapClickLocation);
  mapClickRef.current = onMapClickLocation;
  const roadblockReportRef = useRef(onReportRoadblock);
  roadblockReportRef.current = onReportRoadblock;
  const markRoadblockRef = useRef(markRoadblockMode);
  markRoadblockRef.current = markRoadblockMode;
  const focusDispatchRef = useRef(onFocusDispatch);
  focusDispatchRef.current = onFocusDispatch;

  useEffect(() => {
    if (!hasMovingDispatch && markRoadblockMode) {
      setMarkRoadblockMode(false);
    }
  }, [hasMovingDispatch, markRoadblockMode]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.495, 77.465],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Math.round(e.latlng.lat * 10000) / 10000;
      const lng = Math.round(e.latlng.lng * 10000) / 10000;
      if (markRoadblockRef.current && roadblockReportRef.current) {
        roadblockReportRef.current(lat, lng);
        setMarkRoadblockMode(false);
        return;
      }
      if (mapClickRef.current) {
        mapClickRef.current(lat, lng);
      }
    });

    routeLayerRef.current = L.layerGroup().addTo(map);
    staticLayerRef.current = L.layerGroup().addTo(map);
    ambulanceLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      staticLayerRef.current = null;
      ambulanceLayerRef.current = null;
      ambulanceMarkersRef.current.clear();
      ambulanceActiveRef.current.clear();
    };
  }, []);

  // Draw glowing OSRM road route polylines for ALL concurrent active dispatches + Roadblock Zones
  useEffect(() => {
    const rGroup = routeLayerRef.current;
    if (!rGroup) return;
    rGroup.clearLayers();

    // Draw traffic jam / roadblock hazard markers & geofence circles
    roadblocks.forEach((zone) => {
      L.circle([zone.lat, zone.lng], {
        radius: zone.radiusKm * 450,
        color: '#EA580C',
        weight: 2,
        dashArray: '5 5',
        fillColor: '#F97316',
        fillOpacity: 0.22,
      }).addTo(rGroup);

      const jamIcon = L.divIcon({
        className: 'custom-roadblock-pin',
        html: `
          <div style="
            background:#EA580C;
            color:#FFFFFF;
            border:2px solid #FFFFFF;
            box-shadow:0 3px 10px rgba(234,88,12,0.45);
            border-radius:8px;
            padding:2px 6px;
            font-size:10px;
            font-weight:800;
            font-family:'JetBrains Mono',monospace;
            white-space:nowrap;
          ">🚧 JAM</div>
        `,
        iconSize: [58, 22],
        iconAnchor: [29, 11],
      });
      L.marker([zone.lat, zone.lng], { icon: jamIcon, zIndexOffset: 900 })
        .addTo(rGroup)
        .bindTooltip(`Roadblock / Jam: ${zone.label}`, {
          direction: 'top',
          offset: [0, -10],
          className: 'hosp-hover-tip',
        });
    });

    dispatches.forEach((d, idx) => {
      if (d.phase === 'arrived') return;
      const isFocused = focusedDispatch?.id === d.id;
      const transitColor = isFocused
        ? '#DC2626'
        : DISPATCH_ACCENTS[(idx + 1) % DISPATCH_ACCENTS.length];
      const pickupColor = isFocused ? '#0284C7' : transitColor;

      const targetLat = d.phase === 'to_patient' ? d.patientLat : d.hospitalLat;
      const targetLng = d.phase === 'to_patient' ? d.patientLng : d.hospitalLng;

      const activeCoords: [number, number][] =
        d.activeRouteCoords && d.activeRouteCoords.length >= 2
          ? d.activeRouteCoords
          : [
              [d.ambulanceLat, d.ambulanceLng],
              [targetLat, targetLng],
            ];

      const { remainingCoords } = samplePointAlongRoute(activeCoords, d.routeProgress ?? 0);

      if (d.phase === 'to_patient') {
        L.polyline(remainingCoords, {
          color: pickupColor,
          weight: isFocused ? 8 : 5,
          opacity: isFocused ? 0.18 : 0.12,
        }).addTo(rGroup);
        L.polyline(remainingCoords, {
          color: pickupColor,
          weight: isFocused ? 4 : 3,
          dashArray: '10 6',
          opacity: isFocused ? 0.95 : 0.72,
          className: 'route-flow-line',
        }).addTo(rGroup);

        const coords2: [number, number][] =
          d.nextRouteCoords && d.nextRouteCoords.length >= 2
            ? d.nextRouteCoords
            : [
                [d.patientLat, d.patientLng],
                [d.hospitalLat, d.hospitalLng],
              ];
        L.polyline(coords2, {
          color: transitColor,
          weight: isFocused ? 3.5 : 2.5,
          dashArray: '7 7',
          opacity: isFocused ? 0.65 : 0.45,
        }).addTo(rGroup);
      } else {
        L.polyline(remainingCoords, {
          color: transitColor,
          weight: isFocused ? 9 : 6,
          opacity: isFocused ? 0.2 : 0.14,
        }).addTo(rGroup);
        L.polyline(remainingCoords, {
          color: transitColor,
          weight: isFocused ? 4.5 : 3.2,
          dashArray: '10 6',
          opacity: isFocused ? 0.96 : 0.78,
          className: 'route-flow-line',
        }).addTo(rGroup);
      }
    });
  }, [dispatches, focusedDispatch?.id, roadblocks]);

  // Draw clean circular Hospital pins & Patient radar dots
  useEffect(() => {
    const map = mapRef.current;
    const group = staticLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const pLat = focusedDispatch ? focusedDispatch.patientLat : patientLocation.lat;
    const pLng = focusedDispatch ? focusedDispatch.patientLng : patientLocation.lng;
    const pLabel = focusedDispatch ? focusedDispatch.patientLabel : patientLocation.label;
    const activeBedType = focusedDispatch ? focusedDispatch.requiredBedType : focusBedType;

    const targetedHospitalIds = new Set(dispatches.map((d) => d.hospitalId));

    hospitals.forEach((h) => {
      const count = h.beds[activeBedType];
      const locked = h.lockedBeds[activeBedType];
      const isFocusedTarget = focusedDispatch?.hospitalId === h.id;
      const isAnyTarget = targetedHospitalIds.has(h.id);
      const isHighlighted = highlightedHospitalId === h.id;
      const status = getBedRingColor(count);

      const size = isFocusedTarget || isHighlighted ? 40 : isAnyTarget ? 37 : 34;

      const iconHtml = `
        <div style="position:relative;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;">
          ${
            isAnyTarget
              ? `<div class="patient-radar-ring" style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(220,38,38,0.22);border:1.5px solid ${
                  isFocusedTarget ? '#DC2626' : '#7C3AED'
                };"></div>`
              : ''
          }
          <div style="
            width:${size}px;
            height:${size}px;
            border-radius:9999px;
            background:#FFFFFF;
            border:3px solid ${
              isFocusedTarget
                ? '#DC2626'
                : isAnyTarget
                ? '#7C3AED'
                : isHighlighted
                ? '#0284C7'
                : status.ring
            };
            box-shadow:0 3px 10px rgba(15,23,42,0.18);
            display:flex;
            align-items:center;
            justify-content:center;
            font-family:'JetBrains Mono',monospace;
            font-size:12px;
            font-weight:800;
            color:${isAnyTarget ? '#DC2626' : '#0F172A'};
          ">${count}</div>
          ${
            locked > 0
              ? `<span style="position:absolute;top:-3px;right:-4px;background:#D97706;color:#FFFFFF;border:1.5px solid #FFFFFF;border-radius:9999px;width:15px;height:15px;font-size:9px;font-weight:800;display:flex;align-items:center;justify-content:center;">${locked}</span>`
              : ''
          }
        </div>
      `;

      const icon = L.divIcon({
        className: 'custom-hospital-circle',
        html: iconHtml,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([h.lat, h.lng], {
        icon,
        zIndexOffset: isFocusedTarget ? 600 : isAnyTarget ? 500 : isHighlighted ? 400 : 100,
      }).addTo(group);

      marker.bindTooltip(`${h.name} (${count} ${formatBedLabel(activeBedType)})`, {
        direction: 'top',
        offset: [0, -16],
        className: 'hosp-hover-tip',
      });

      marker.bindPopup(`
        <div style="min-width:220px;font-family:Inter,sans-serif;color:#0F172A;">
          <div style="font-weight:700;font-size:13px;color:#0F172A;">${h.name}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:8px;">${h.area}</div>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:5px;font-size:11px;margin-bottom:8px;font-family:'JetBrains Mono',monospace;">
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:3px 6px;"><strong>ICU:</strong> ${h.beds.icu}</div>
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:3px 6px;"><strong>Vent:</strong> ${h.beds.ventilator}</div>
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:3px 6px;"><strong>O2:</strong> ${h.beds.oxygen}</div>
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:3px 6px;"><strong>Gen:</strong> ${h.beds.general}</div>
          </div>
          <div style="font-size:11px;color:#475569;">${h.specialties.join(' • ')}</div>
        </div>
      `);

      if (onSelectHospital) {
        marker.on('click', () => onSelectHospital(h.id));
      }
    });

    // Pulsing Blue Radar Dot for primary/idle Patient + markers for additional parallel dispatches
    if (dispatches.length === 0) {
      const patientIcon = L.divIcon({
        className: 'custom-patient-radar',
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:26px;height:26px;">
            <div class="patient-radar-ring" style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(2,132,199,0.28);border:1.5px solid #0284C7;"></div>
            <div style="width:14px;height:14px;border-radius:9999px;background:#0284C7;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(2,132,199,0.5);"></div>
          </div>
        `,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([pLat, pLng], { icon: patientIcon, zIndexOffset: 700 })
        .addTo(group)
        .bindTooltip(`Patient: ${pLabel}`, {
          direction: 'top',
          offset: [0, -12],
          className: 'hosp-hover-tip',
        })
        .bindPopup(`<strong>Patient Pickup</strong><br/><span style="color:#475569;">${pLabel}</span>`);
    } else {
      dispatches.forEach((d, idx) => {
        const isFocused = focusedDispatch?.id === d.id;
        const dotColor = isFocused
          ? '#0284C7'
          : DISPATCH_ACCENTS[(idx + 1) % DISPATCH_ACCENTS.length];
        const patientIcon = L.divIcon({
          className: 'custom-patient-radar',
          html: `
            <div style="position:relative;display:flex;align-items:center;justify-content:center;width:26px;height:26px;">
              ${
                isFocused
                  ? `<div class="patient-radar-ring" style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(2,132,199,0.28);border:1.5px solid ${dotColor};"></div>`
                  : ''
              }
              <div style="width:14px;height:14px;border-radius:9999px;background:${dotColor};border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(2,132,199,0.45);"></div>
            </div>
          `,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        const m = L.marker([d.patientLat, d.patientLng], {
          icon: patientIcon,
          zIndexOffset: isFocused ? 750 : 650,
        })
          .addTo(group)
          .bindTooltip(`${d.ambulanceId} Pickup: ${d.patientLabel}`, {
            direction: 'top',
            offset: [0, -12],
            className: 'hosp-hover-tip',
          });
        m.on('click', () => {
          focusDispatchRef.current?.(d.id);
        });
      });
    }

    const targetSignature =
      dispatches.length > 0
        ? dispatches.map((d) => `${d.id}-${d.hospitalId}-${d.ambulanceId}`).join('|')
        : `idle-${patientLocation.lat.toFixed(3)},${patientLocation.lng.toFixed(3)}`;

    if (lastFittedTargetRef.current !== targetSignature) {
      lastFittedTargetRef.current = targetSignature;
      if (dispatches.length > 0) {
        const pts: [number, number][] = [];
        dispatches.forEach((d) => {
          pts.push([d.ambulanceLat, d.ambulanceLng]);
          pts.push([d.patientLat, d.patientLng]);
          pts.push([d.hospitalLat, d.hospitalLng]);
        });
        const bounds = L.latLngBounds(pts);
        map.fitBounds(bounds.pad(0.28), { maxZoom: 14, animate: true });
      } else {
        const distToNcr = haversineKm(pLat, pLng, 28.481, 77.508);
        if (distToNcr > 45) {
          map.setView([pLat, pLng], 13, { animate: true });
        } else {
          const pts: [number, number][] = [
            ...hospitals.map((h) => [h.lat, h.lng] as [number, number]),
            [pLat, pLng],
          ];
          const bounds = L.latLngBounds(pts);
          map.fitBounds(bounds.pad(0.14), { maxZoom: 12 });
        }
      }
    }
  }, [
    dispatches,
    focusedDispatch,
    focusBedType,
    highlightedHospitalId,
    hospitals,
    onSelectHospital,
    patientLocation,
  ]);

  // Persistent Ambulance Markers for ALL ambulances (including simultaneous dispatches)
  useEffect(() => {
    const ambGroup = ambulanceLayerRef.current;
    if (!ambGroup) return;

    const activeIds = new Set(ambulances.map((a) => a.id));
    for (const [id, marker] of ambulanceMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        ambGroup.removeLayer(marker);
        ambulanceMarkersRef.current.delete(id);
        ambulanceActiveRef.current.delete(id);
      }
    }

    ambulances.forEach((amb) => {
      const idx = dispatches.findIndex((d) => d.ambulanceId === amb.id);
      const ambDispatch = idx >= 0 ? dispatches[idx] : null;
      const isFocused = Boolean(ambDispatch && focusedDispatch?.id === ambDispatch.id);
      const isDispatched = Boolean(ambDispatch);
      const accentHex = isFocused
        ? '#DC2626'
        : DISPATCH_ACCENTS[(idx + 1) % DISPATCH_ACCENTS.length];

      const lat = ambDispatch ? ambDispatch.ambulanceLat : amb.lat;
      const lng = ambDispatch ? ambDispatch.ambulanceLng : amb.lng;

      const iconKey = `${isFocused}-${isDispatched}-${amb.status}-${accentHex}`;
      const existing = ambulanceMarkersRef.current.get(amb.id);
      const prevKey = ambulanceActiveRef.current.get(amb.id);

      if (existing) {
        existing.setLatLng([lat, lng]);
        existing.setZIndexOffset(isFocused ? 1050 : isDispatched ? 950 : amb.status === 'Breakdown' ? 500 : 300);
        if (prevKey !== iconKey) {
          existing.setIcon(buildAmbulanceIcon(amb, isFocused, isDispatched, accentHex));
          ambulanceActiveRef.current.set(amb.id, iconKey);
        }
      } else {
        const marker = L.marker([lat, lng], {
          icon: buildAmbulanceIcon(amb, isFocused, isDispatched, accentHex),
          zIndexOffset: isFocused ? 1050 : isDispatched ? 950 : amb.status === 'Breakdown' ? 500 : 300,
        })
          .addTo(ambGroup)
          .bindPopup(
            `<strong>${amb.id}</strong> (${amb.status})<br/><span style="color:#475569;">${amb.vehicleType}<br/>Driver: ${amb.driverName}</span>`
          );
        marker.on('click', () => {
          const matched = dispatches.find((d) => d.ambulanceId === amb.id);
          if (matched) focusDispatchRef.current?.(matched.id);
        });
        ambulanceMarkersRef.current.set(amb.id, marker);
        ambulanceActiveRef.current.set(amb.id, iconKey);
      }
    });
  }, [ambulances, dispatches, focusedDispatch?.id]);

  const liveMetrics = focusedDispatch
    ? (() => {
        const pickupKm =
          focusedDispatch.phase === 'to_patient'
            ? haversineKm(
                focusedDispatch.ambulanceLat,
                focusedDispatch.ambulanceLng,
                focusedDispatch.patientLat,
                focusedDispatch.patientLng
              )
            : 0;
        const hospitalKm =
          focusedDispatch.phase === 'to_patient'
            ? haversineKm(
                focusedDispatch.patientLat,
                focusedDispatch.patientLng,
                focusedDispatch.hospitalLat,
                focusedDispatch.hospitalLng
              )
            : focusedDispatch.phase === 'to_hospital'
            ? haversineKm(
                focusedDispatch.ambulanceLat,
                focusedDispatch.ambulanceLng,
                focusedDispatch.hospitalLat,
                focusedDispatch.hospitalLng
              )
            : 0;
        const pickupSec = estimateRoadEtaSeconds(pickupKm);
        const hospitalSec = estimateRoadEtaSeconds(hospitalKm);
        return { pickupKm, hospitalKm, pickupSec, hospitalSec };
      })()
    : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F1F5F9]">
      <div
        ref={containerRef}
        className={`w-full ${heightClass} ${markRoadblockMode ? 'cursor-crosshair' : ''}`}
      />

      {/* Top-Right Floating White Status Pill: Fleet + Interactive Roadblock Marking */}
      {showFleetOverlay && (
        <div className="absolute right-3 top-3 z-[400] flex max-w-[92%] flex-wrap items-center justify-end gap-2">
          {onReportRoadblock && hasMovingDispatch && (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white/95 px-2.5 py-1.5 shadow-sm backdrop-blur">
              <button
                type="button"
                onClick={() => setMarkRoadblockMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  markRoadblockMode
                    ? 'bg-[#EA580C] text-white shadow-xs animate-pulse'
                    : 'bg-orange-50 text-[#C2410C] ring-1 ring-orange-200 hover:bg-orange-100'
                }`}
                title="Click anywhere on a road to simulate a traffic jam / roadblock"
              >
                <Construction className="h-3.5 w-3.5" />
                {markRoadblockMode ? 'Click Map Road...' : 'Mark Roadblock'}
              </button>
              {roadblocks.length > 0 && onClearRoadblocks && (
                <button
                  type="button"
                  onClick={onClearRoadblocks}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-[#475569] transition hover:bg-slate-200 hover:text-[#0F172A]"
                  title="Clear all roadblocks"
                >
                  <X className="h-3 w-3" />
                  Clear Jams ({roadblocks.length})
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
              Fleet
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {ambulances.map((amb) => {
                const busy = amb.status === 'Dispatched';
                const broken = amb.status === 'Breakdown';
                const linkedDispatch = dispatches.find((d) => d.ambulanceId === amb.id);
                const isFocused = Boolean(linkedDispatch && focusedDispatch?.id === linkedDispatch.id);
                return (
                  <button
                    key={amb.id}
                    type="button"
                    disabled={!linkedDispatch}
                    onClick={() => linkedDispatch && onFocusDispatch?.(linkedDispatch.id)}
                    className={`font-mono-data inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                      broken
                        ? 'bg-amber-50 text-[#D97706] ring-1 ring-amber-200'
                        : isFocused
                        ? 'bg-[#DC2626] text-white shadow-xs'
                        : busy
                        ? 'bg-red-50 text-[#DC2626] ring-1 ring-red-200 hover:bg-red-100'
                        : 'bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        broken
                          ? 'bg-[#D97706]'
                          : isFocused
                          ? 'bg-white animate-ping'
                          : busy
                          ? 'bg-[#DC2626] animate-ping'
                          : 'bg-[#059669]'
                      }`}
                    />
                    {amb.id}
                    {broken ? ' (Down)' : ''}
                  </button>
                );
              })}
            </div>
            {onMapClickLocation && !hasMovingDispatch && (
              <span className="hidden border-l border-[#E2E8F0] pl-2 text-[11px] text-[#475569] xl:inline">
                Click map to move pickup
              </span>
            )}
          </div>
        </div>
      )}

      {markRoadblockMode && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-[450] -translate-x-1/2 rounded-full border border-orange-300 bg-[#EA580C] px-4 py-1.5 text-xs font-bold text-white shadow-lg">
          <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
          Click on any road on the map to drop a Traffic Jam / Roadblock
        </div>
      )}

      {/* Bottom Legend Pill (when no dispatch overlay card) */}
      {(!focusedDispatch || !showBottomDispatchCard) && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white/95 px-3 py-1.5 text-[11px] font-medium text-[#475569] shadow-sm">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#059669] bg-white" />
            Available (≥3)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#D97706] bg-white" />
            Filling Fast (1–2)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#DC2626] bg-white" />
            Full (0)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0284C7]" />
            Patient
          </span>
        </div>
      )}

      {/* Floating Bottom Live ETA & Multi-Unit Switcher Card on Dispatch */}
      {focusedDispatch && showBottomDispatchCard && liveMetrics && (
        <div className="animate-enter absolute inset-x-3 bottom-3 z-[400] mx-auto max-w-2xl rounded-xl border border-[#E2E8F0] bg-white/95 p-3.5 shadow-lg backdrop-blur">
          {dispatches.length > 1 && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                {dispatches.length} Active Emergencies Running
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {dispatches.map((d) => {
                  const selected = d.id === focusedDispatch.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onFocusDispatch?.(d.id)}
                      className={`font-mono-data rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                        selected
                          ? 'bg-[#0F172A] text-white'
                          : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                      }`}
                    >
                      {d.ambulanceId} → {d.hospitalName.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono-data shrink-0 rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-bold text-white">
                {focusedDispatch.ambulanceId}
              </span>
              <span className="truncate text-sm font-bold text-[#0F172A]">
                {focusedDispatch.hospitalName}
              </span>
              <span className="font-mono-data inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#059669] ring-1 ring-emerald-200">
                <ShieldCheck className="h-3 w-3" />
                {focusedDispatch.matchScore}/100
              </span>
              {focusedDispatch.stabilizationPlan && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-bold text-cyan-800 ring-1 ring-cyan-200">
                  {focusedDispatch.stabilizationPlan.stage === 'transferring_to_specialty'
                    ? 'Stage 2 → Best Specialty'
                    : 'Stage 1 → Nearest Stabilize'}
                </span>
              )}
              {focusedDispatch.roadblockAlert && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-[#C2410C] ring-1 ring-orange-200">
                  <Construction className="h-3 w-3" />
                  Jam Detoured
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-[#D97706] ring-1 ring-amber-200">
                <Lock className="h-3 w-3" />
                1 {formatBedLabel(focusedDispatch.requiredBedType)} Bed Locked
              </span>
              <button
                onClick={() => navigate('/ambulance')}
                className="inline-flex items-center gap-1 rounded-md bg-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-700"
              >
                Driver View
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[11px] font-medium text-[#475569]">
                {focusedDispatch.breakdownAlert ? '1. Backup → Handover' : '1. Ambulance → You'}
              </div>
              <div className="font-mono-data mt-0.5 text-base font-bold text-[#0284C7]">
                {focusedDispatch.phase === 'to_patient'
                  ? formatEtaClock(liveMetrics.pickupSec)
                  : focusedDispatch.breakdownAlert
                  ? 'Handover ✓'
                  : 'Picked Up ✓'}
              </div>
              {focusedDispatch.phase === 'to_patient' && (
                <div className="font-mono-data text-[11px] text-[#475569]">
                  {liveMetrics.pickupKm} km away
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-medium text-[#475569]">
                2. After Boarding → ER
              </div>
              <div className="font-mono-data mt-0.5 text-base font-bold text-[#DC2626]">
                {focusedDispatch.phase === 'arrived'
                  ? 'Arrived ✓'
                  : formatEtaClock(liveMetrics.hospitalSec)}
              </div>
              {focusedDispatch.phase !== 'arrived' && (
                <div className="font-mono-data text-[11px] text-[#475569]">
                  {liveMetrics.hospitalKm} km to hospital
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-medium text-[#475569]">Route Status</div>
              <div className="mt-0.5 text-xs font-bold text-[#0F172A]">
                {focusedDispatch.stabilizationPlan?.stage === 'at_stabilization'
                  ? 'Stabilizing → Transferring'
                  : focusedDispatch.stabilizationPlan?.stage === 'to_stabilization'
                  ? focusedDispatch.phase === 'to_patient'
                    ? 'Pickup → Nearest ER'
                    : 'To Nearest Stabilization ER'
                  : focusedDispatch.stabilizationPlan?.stage === 'transferring_to_specialty'
                  ? focusedDispatch.phase === 'arrived'
                    ? 'Arrived Specialty ER'
                    : 'Stage 2 → Specialty ER'
                  : focusedDispatch.phase === 'to_patient'
                  ? 'En Route to Pickup'
                  : focusedDispatch.phase === 'to_hospital'
                  ? 'Transporting to ER'
                  : 'Arrived at ER Bay'}
              </div>
              <div className="text-[11px] text-[#059669]">
                {focusedDispatch.roadblockAlert
                  ? 'Alternate Jam-Free Route'
                  : focusedDispatch.isRoadRoute
                  ? 'OSRM Live Road Route'
                  : 'Direct Telemetry Route'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
