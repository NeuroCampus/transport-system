'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useLoadScript, GoogleMap, MarkerF, InfoWindowF, PolylineF } from '@react-google-maps/api';
import { LocateFixed, Navigation } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const MAP_LIBRARIES: ('places' | 'geometry')[] = ['places', 'geometry'];
const DEFAULT_CENTER = { lat: 12.9400, lng: 77.6280 };
const ROUTE_COLORS = ['#0D9488', '#0B1437', '#F59E0B', '#6366F1', '#EF4444'];

function timeAgo(ts?: string): string {
  if (!ts) return 'Never';
  const normalized = ts.endsWith('Z') || ts.includes('+') ? ts : `${ts}Z`;
  const ms = new Date(normalized).getTime();
  if (Number.isNaN(ms)) return 'Never';
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface BusPosition {
  id: number;
  bus_number: string;
  route_name: string;
  route_color: string;
  current_lat: number | null;
  current_lng: number | null;
  current_speed: number;
  tracking_status: string;
  driver_name: string;
  battery_level?: number;
  last_seen?: string;
}

export interface Stop {
  id: number;
  name: string;
  lat: number;
  lng: number;
  route_id: number;
}

interface BusMapProps {
  buses: BusPosition[];
  stops?: Stop[];
  focusBusId?: number | null;
  height?: string;
  onMapClick?: (lat: number, lng: number) => void;
  previewStop?: { lat: number; lng: number; name?: string } | null;
}

function makeBusIcon(isConnected: boolean, color: string): google.maps.Symbol {
  return {
    path: 'M-9,-14 L9,-14 Q11,-14 11,-12 L11,8 Q11,10 9,10 L7,10 L7,14 L3,14 L3,10 L-3,10 L-3,14 L-7,14 L-7,10 L-9,10 Q-11,10 -11,8 L-11,-12 Q-11,-14 -9,-14 Z M-8,-9 L8,-9 L8,-2 L-8,-2 Z',
    fillColor: isConnected ? color : '#6e7681',
    fillOpacity: 1,
    strokeColor: '#ffffff',
    strokeWeight: 1.5,
    scale: 1.1,
    anchor: new google.maps.Point(0, 0),
  };
}

function makeStopIcon(): google.maps.Symbol {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    fillColor: '#0284c7',
    fillOpacity: 0.9,
    strokeColor: '#ffffff',
    strokeWeight: 2,
    scale: 6,
  };
}

export default function BusMap({ buses, stops = [], focusBusId, height = 'h-full', onMapClick, previewStop }: BusMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';
  const hasValidKey = Boolean(apiKey && !apiKey.startsWith('your-'));

  if (!hasValidKey) {
    return <LeafletBusMap buses={buses} stops={stops} focusBusId={focusBusId} height={height} onMapClick={onMapClick} previewStop={previewStop} />;
  }

  return <GoogleBusMap apiKey={apiKey} buses={buses} stops={stops} focusBusId={focusBusId} height={height} onMapClick={onMapClick} />;
}

function GoogleBusMap({
  apiKey,
  buses,
  stops = [],
  focusBusId,
  height = 'h-full',
}: BusMapProps & { apiKey: string }) {
  const { isLoaded, loadError } = useLoadScript({
    googleMapsApiKey: apiKey,
    libraries: MAP_LIBRARIES,
  });

  const mapRef = useRef<google.maps.Map | null>(null);
  const [selectedBusId, setSelectedBusId] = useState<number | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null);

  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
  }, []);

  useEffect(() => {
    if (!mapRef.current || focusBusId == null) return;
    const bus = buses.find(b => b.id === focusBusId);
    if (bus?.current_lat && bus?.current_lng) {
      mapRef.current.panTo({ lat: bus.current_lat, lng: bus.current_lng });
      mapRef.current.setZoom(16);
    }
  }, [focusBusId, buses]);

  useEffect(() => {
    if (!mapRef.current || !isLoaded || focusBusId != null) return;
    const valid = buses.filter(b => b.current_lat && b.current_lng);
    if (valid.length === 0) return;
    if (valid.length === 1) {
      mapRef.current.panTo({ lat: valid[0].current_lat!, lng: valid[0].current_lng! });
      mapRef.current.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    valid.forEach(b => bounds.extend({ lat: b.current_lat!, lng: b.current_lng! }));
    stops.forEach(s => bounds.extend({ lat: s.lat, lng: s.lng }));
    mapRef.current.fitBounds(bounds, 60);
  }, [buses, stops, isLoaded, focusBusId]);

  if (loadError) {
    return <LeafletBusMap buses={buses} stops={stops} focusBusId={focusBusId} height={height} />;
  }

  if (!isLoaded) {
    return (
      <div className={`${height} flex items-center justify-center rounded-2xl bg-slate-50 border border-slate-200/80`}>
        <div className="flex flex-col items-center gap-3">
          <span className="w-8 h-8 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
          <p className="text-xs text-slate-500">Loading map…</p>
        </div>
      </div>
    );
  }

  const routeGroups: Record<number, Stop[]> = {};
  stops.forEach(s => {
    if (!routeGroups[s.route_id]) routeGroups[s.route_id] = [];
    routeGroups[s.route_id].push(s);
  });

  const selectedBus = buses.find(b => b.id === selectedBusId) ?? null;
  const selectedStop = stops.find(s => s.id === selectedStopId) ?? null;

  return (
    <div className={`relative isolate z-0 ${height} rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50`}>
      <GoogleMap
        mapContainerClassName="w-full h-full"
        center={DEFAULT_CENTER}
        zoom={13}
        onLoad={onMapLoad}
        options={{
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
        }}
        onClick={() => { setSelectedBusId(null); setSelectedStopId(null); }}
      >
        {Object.entries(routeGroups).map(([routeId, routeStops], idx) => (
          <PolylineF
            key={`route-${routeId}`}
            path={routeStops.map(s => ({ lat: s.lat, lng: s.lng }))}
            options={{
              strokeColor: ROUTE_COLORS[idx % ROUTE_COLORS.length],
              strokeOpacity: 0.7,
              strokeWeight: 4,
              geodesic: true,
            }}
          />
        ))}

        {stops.map(stop => (
          <MarkerF
            key={`stop-${stop.id}`}
            position={{ lat: stop.lat, lng: stop.lng }}
            icon={makeStopIcon()}
            title={stop.name}
            onClick={() => { setSelectedStopId(stop.id); setSelectedBusId(null); }}
          />
        ))}

        {selectedStop && (
          <InfoWindowF
            position={{ lat: selectedStop.lat, lng: selectedStop.lng }}
            onCloseClick={() => setSelectedStopId(null)}
          >
            <div className="p-1 text-slate-900">
              <p className="font-bold text-xs">{selectedStop.name}</p>
              <p className="text-[11px] text-slate-500">Bus Stop</p>
            </div>
          </InfoWindowF>
        )}

        {buses
          .filter(b => b.current_lat != null && b.current_lng != null)
          .map(bus => {
            const isConnected = bus.tracking_status === 'connected';
            return (
              <MarkerF
                key={`bus-${bus.id}`}
                position={{ lat: bus.current_lat!, lng: bus.current_lng! }}
                icon={makeBusIcon(isConnected, bus.route_color || '#f59e0b')}
                title={`${bus.bus_number} — ${bus.route_name}`}
                onClick={() => { setSelectedBusId(bus.id); setSelectedStopId(null); }}
              />
            );
          })}

        {selectedBus && selectedBus.current_lat != null && selectedBus.current_lng != null && (
          <InfoWindowF
            position={{ lat: selectedBus.current_lat, lng: selectedBus.current_lng }}
            onCloseClick={() => setSelectedBusId(null)}
          >
            <div className="p-1.5 min-w-[175px] text-slate-900 space-y-1">
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full inline-block ${selectedBus.tracking_status === 'connected' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <span className="font-bold text-sm">{selectedBus.bus_number}</span>
              </div>
              <p className="text-xs text-slate-600 font-medium">{selectedBus.route_name}</p>
              <div className="text-xs text-slate-500 space-y-0.5 pt-0.5 border-t border-slate-100">
                <div>Driver: <span className="text-slate-800 font-medium">{selectedBus.driver_name || 'N/A'}</span></div>
                <div>Speed: <span className="text-slate-800 font-medium">{selectedBus.current_speed} km/h</span></div>
                {selectedBus.last_seen && <div>Updated: <span className="text-slate-800 font-medium">{timeAgo(selectedBus.last_seen)}</span></div>}
              </div>
            </div>
          </InfoWindowF>
        )}
      </GoogleMap>

      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-white/90 backdrop-blur-sm border border-slate-200/80 rounded-full px-3 py-1 text-xs font-semibold text-slate-800 shadow-xs pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
        {buses.filter(b => b.tracking_status === 'connected').length} live
      </div>
    </div>
  );
}

function buildSchoolBusIcon(bus: BusPosition, facingLeft = false): L.DivIcon {
  const isConnected = bus.tracking_status === 'connected';
  const dotColor = isConnected ? '#10b981' : '#ef4444';
  const label = bus.bus_number.split('-').pop() || bus.bus_number;
  const flip = facingLeft ? 'transform:scaleX(-1);' : '';

  return L.divIcon({
    className: '',
    iconSize: [56, 54],
    iconAnchor: [28, 32],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;">
        <div style="position:relative;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;width:44px;height:44px;border-radius:9999px;background:${isConnected ? 'rgba(245,158,11,0.22)' : 'rgba(239,68,68,0.18)'};"></span>
          <svg width="38" height="30" viewBox="0 0 48 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="position:relative;filter:drop-shadow(0 3px 6px rgba(11,20,55,0.35));${flip}">
            <rect x="3" y="6" width="42" height="22" rx="6" fill="${isConnected ? '#F59E0B' : '#94A3B8'}" stroke="#0B1437" stroke-width="2"/>
            <path d="M8 6H40C41.5 6 42.8 6.8 43.5 8H4.5C5.2 6.8 6.5 6 8 6Z" fill="#FDE68A"/>
            <rect x="7" y="10" width="7" height="7" rx="1.5" fill="#E0F2FE" stroke="#0B1437" stroke-width="1.2"/>
            <rect x="16" y="10" width="7" height="7" rx="1.5" fill="#E0F2FE" stroke="#0B1437" stroke-width="1.2"/>
            <rect x="25" y="10" width="7" height="7" rx="1.5" fill="#E0F2FE" stroke="#0B1437" stroke-width="1.2"/>
            <path d="M34 10H40C41.1 10 42 10.9 42 12V17H34V10Z" fill="#BAE6FD" stroke="#0B1437" stroke-width="1.2"/>
            <rect x="4" y="19.5" width="40" height="2.2" fill="#0B1437"/>
            <circle cx="42.5" cy="24.5" r="1.6" fill="#FEF08A"/>
            <circle cx="5.5" cy="24.5" r="1.5" fill="#EF4444"/>
            <circle cx="13" cy="29" r="4.5" fill="#0B1437" stroke="#FFFFFF" stroke-width="1.5"/>
            <circle cx="13" cy="29" r="1.5" fill="#CBD5E1"/>
            <circle cx="35" cy="29" r="4.5" fill="#0B1437" stroke="#FFFFFF" stroke-width="1.5"/>
            <circle cx="35" cy="29" r="1.5" fill="#CBD5E1"/>
          </svg>
        </div>
        <div style="display:flex;align-items:center;gap:4px;background:#0B1437;color:#fff;padding:2px 7px;border-radius:9999px;font-family:Inter,sans-serif;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(11,20,55,0.3);border:1.5px solid #fff;white-space:nowrap;">
          <span style="width:6px;height:6px;border-radius:9999px;background:${dotColor};display:inline-block;"></span>
          <span>${label}</span>
        </div>
      </div>
    `,
  });
}

/**
 * Real interactive OpenStreetMap with OSRM road routing, smooth GPS glide, and live ETA.
 */
function LeafletBusMap({ buses, stops = [], focusBusId, height = 'h-full', onMapClick, previewStop }: BusMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.LayerGroup | null>(null);
  const busMarkersRef = useRef<Map<number, { marker: L.Marker; lat: number; lng: number; anim?: number }>>(new Map());
  const routeCacheRef = useRef<Map<string, [number, number][]>>(new Map());
  const hasFittedRef = useRef(false);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
      zoom: 14,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    previewLayerRef.current = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(e.latlng.lat, e.latlng.lng);
    });
    mapRef.current = map;

    return () => {
      busMarkersRef.current.forEach(v => { if (v.anim) cancelAnimationFrame(v.anim); });
      busMarkersRef.current.clear();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      previewLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  // Render preview pin & pan when admin picks/searches a stop
  useEffect(() => {
    const map = mapRef.current;
    const previewLayer = previewLayerRef.current;
    if (!map || !previewLayer) return;
    previewLayer.clearLayers();
    if (!previewStop) return;

    L.circleMarker([previewStop.lat, previewStop.lng], {
      radius: 9,
      fillColor: '#10b981',
      color: '#0B1437',
      weight: 3,
      fillOpacity: 0.9,
    })
      .bindPopup(`<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>${previewStop.name || 'Selected Stop'}</strong><br/><span style="color:#64748b;">Pending Stop Pin</span></div>`)
      .addTo(previewLayer)
      .openPopup();

    map.setView([previewStop.lat, previewStop.lng], 15, { animate: true });
  }, [previewStop]);

  // Draw road-snapped routes (OSRM) + stop markers
  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;

    let cancelled = false;
    routeLayer.clearLayers();

    const routeGroups: Record<number, Stop[]> = {};
    stops.forEach(s => {
      if (!routeGroups[s.route_id]) routeGroups[s.route_id] = [];
      routeGroups[s.route_id].push(s);
    });

    const drawRoutes = async () => {
      const entries = Object.entries(routeGroups);
      for (let idx = 0; idx < entries.length; idx++) {
        const [routeId, routeStops] = entries[idx];
        if (routeStops.length < 2) continue;

        const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
        const key = `${routeId}:${routeStops.map(s => `${s.lat},${s.lng}`).join('|')}`;
        let roadCoords = routeCacheRef.current.get(key);

        if (!roadCoords) {
          try {
            const coordStr = routeStops.map(s => `${s.lng},${s.lat}`).join(';');
            const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`);
            if (res.ok) {
              const json = await res.json();
              const coords = json?.routes?.[0]?.geometry?.coordinates;
              if (Array.isArray(coords) && coords.length > 1) {
                roadCoords = coords.map((c: [number, number]) => [c[1], c[0]] as [number, number]);
                routeCacheRef.current.set(key, roadCoords);
              }
            }
          } catch {
            // Fallback to direct stop-to-stop polyline if OSRM is unreachable
          }
        }

        if (cancelled) return;
        const pts = roadCoords ?? routeStops.map(s => [s.lat, s.lng] as [number, number]);

        // Outer casing + inner route stroke (Swiggy/Zomato style)
        L.polyline(pts, { color: '#0B1437', weight: 6, opacity: 0.25, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayer);
        L.polyline(pts, { color, weight: 4, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayer);
      }

      // Stop pins (skip any invalid coordinates)
      stops
        .filter(s => Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180)
        .forEach(stop => {
          L.circleMarker([stop.lat, stop.lng], {
            radius: 6,
            fillColor: '#ffffff',
            color: '#0B1437',
            weight: 2.5,
            fillOpacity: 1,
          })
            .bindPopup(`<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>${stop.name}</strong><br/><span style="color:#64748b;">Bus Stop</span></div>`)
            .addTo(routeLayer);
        });
    };

    drawRoutes();
    return () => { cancelled = true; };
  }, [stops]);

  // Smoothly animate live bus markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const validBuses = buses.filter(b => b.current_lat != null && b.current_lng != null);
    const activeIds = new Set(validBuses.map(b => b.id));

    // Remove markers for buses no longer present
    busMarkersRef.current.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        if (entry.anim) cancelAnimationFrame(entry.anim);
        entry.marker.remove();
        busMarkersRef.current.delete(id);
      }
    });

    validBuses.forEach(bus => {
      const targetLat = bus.current_lat!;
      const targetLng = bus.current_lng!;
      const isConnected = bus.tracking_status === 'connected';
      const popupHtml = `
        <div style="font-family:Inter,sans-serif;font-size:12px;min-width:155px;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;">${bus.bus_number}</div>
          <div style="color:#475569;margin-bottom:4px;">${bus.route_name}</div>
          <div style="color:#64748b;font-size:11px;">
            Driver: <strong>${bus.driver_name || 'N/A'}</strong><br/>
            Speed: <strong>${bus.current_speed} km/h</strong><br/>
            Status: <strong style="color:${isConnected ? '#10b981' : '#ef4444'};">${isConnected ? 'Live' : 'Disconnected'}</strong>
          </div>
        </div>
      `;

      const existing = busMarkersRef.current.get(bus.id);
      if (!existing) {
        const marker = L.marker([targetLat, targetLng], {
          icon: buildSchoolBusIcon(bus, false),
          zIndexOffset: 500,
        })
          .bindPopup(popupHtml)
          .addTo(map);
        busMarkersRef.current.set(bus.id, { marker, lat: targetLat, lng: targetLng });
      } else {
        existing.marker.setPopupContent(popupHtml);
        const startLat = existing.lat;
        const startLng = existing.lng;
        if (startLat !== targetLat || startLng !== targetLng) {
          const facingLeft = targetLng < startLng;
          existing.marker.setIcon(buildSchoolBusIcon(bus, facingLeft));

          if (existing.anim) cancelAnimationFrame(existing.anim);
          const startTime = performance.now();
          const duration = 1200;

          const step = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const curLat = startLat + (targetLat - startLat) * eased;
            const curLng = startLng + (targetLng - startLng) * eased;
            existing.marker.setLatLng([curLat, curLng]);
            existing.lat = curLat;
            existing.lng = curLng;
            if (t < 1) {
              existing.anim = requestAnimationFrame(step);
            }
          };
          existing.anim = requestAnimationFrame(step);
        }
      }
    });

    if (focusBusId != null) {
      const focused = validBuses.find(b => b.id === focusBusId);
      if (focused) {
        map.panTo([focused.current_lat!, focused.current_lng!], { animate: true });
        return;
      }
    }

    if (!hasFittedRef.current && (validBuses.length > 0 || stops.length > 0)) {
      const validStops = stops.filter(s => Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180);
      const pts: [number, number][] = [
        ...validBuses.map(b => [b.current_lat!, b.current_lng!] as [number, number]),
        ...validStops.map(s => [s.lat, s.lng] as [number, number]),
      ];
      if (pts.length === 1) {
        map.setView(pts[0], 15);
      } else if (pts.length > 1) {
        map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15 });
      }
      hasFittedRef.current = true;
    }
  }, [buses, stops, focusBusId]);

  // Compute Swiggy/Zomato style live ETA for the primary/focused bus
  const liveEta = useMemo(() => {
    const valid = buses.filter(b => b.current_lat != null && b.current_lng != null);
    const target = (focusBusId != null ? valid.find(b => b.id === focusBusId) : valid[0]) ?? null;
    if (!target || stops.length === 0) return null;

    let nearest = stops[0];
    let minKm = Infinity;
    for (const s of stops) {
      const d = haversineKm(target.current_lat!, target.current_lng!, s.lat, s.lng);
      if (d < minKm) {
        minKm = d;
        nearest = s;
      }
    }
    const speedKmh = Math.max(target.current_speed || 0, 25);
    const mins = Math.max(1, Math.round((minKm / speedKmh) * 60));
    return { busNumber: target.bus_number, stopName: nearest.name, mins, km: minKm.toFixed(1) };
  }, [buses, stops, focusBusId]);

  const centerOnBus = () => {
    const map = mapRef.current;
    if (!map) return;
    const validBuses = buses.filter(b => b.current_lat != null && b.current_lng != null);
    if (focusBusId != null) {
      const target = validBuses.find(b => b.id === focusBusId);
      if (target) {
        map.setView([target.current_lat!, target.current_lng!], 16, { animate: true });
        return;
      }
    }
    if (validBuses.length === 1) {
      map.setView([validBuses[0].current_lat!, validBuses[0].current_lng!], 16, { animate: true });
    } else if (validBuses.length > 1) {
      const bounds = L.latLngBounds(validBuses.map(b => [b.current_lat!, b.current_lng!] as [number, number]));
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 16 });
    } else {
      map.setView([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 14, { animate: true });
    }
  };

  return (
    <div className={`relative isolate z-0 ${height} rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50`}>
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Live Badge */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5 bg-white/95 backdrop-blur-sm border border-slate-200/80 rounded-full px-3 py-1 text-xs font-semibold text-slate-800 shadow-xs pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
        {buses.filter(b => b.tracking_status === 'connected').length} live
      </div>

      {/* Swiggy/Zomato Style Live ETA Card */}
      {liveEta && (
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200/80 rounded-2xl px-3.5 py-2 shadow-md flex items-center gap-2.5 max-w-[65%]">
          <div className="w-7 h-7 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Navigation className="w-3.5 h-3.5 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-900 truncate">
              Near {liveEta.stopName} · ~{liveEta.mins} min
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {liveEta.busNumber} · {liveEta.km} km away
            </div>
          </div>
        </div>
      )}

      {/* Current Bus Location Button */}
      <button
        type="button"
        onClick={centerOnBus}
        className="absolute bottom-3 right-3 z-[400] flex items-center gap-1.5 bg-[#0B1437] text-white hover:bg-[#111f54] rounded-full px-3.5 py-2 text-xs font-bold shadow-md transition-all cursor-pointer"
        title="Center on current bus location"
      >
        <LocateFixed className="w-3.5 h-3.5 text-emerald-300" />
        Current Bus Location
      </button>
    </div>
  );
}
