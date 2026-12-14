'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useLoadScript, GoogleMap, MarkerF, InfoWindowF, PolylineF } from '@react-google-maps/api';
import { LocateFixed } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const MAP_LIBRARIES: ('places' | 'geometry')[] = ['places', 'geometry'];
const DEFAULT_CENTER = { lat: 12.9400, lng: 77.6280 };
const ROUTE_COLORS = ['#f59e0b', '#0ea5e9', '#10b981', '#8b5cf6', '#ef4444'];

function timeAgo(ts?: string): string {
  if (!ts) return 'Never';
  const diff = Math.floor((Date.now() - new Date(ts + (ts.endsWith('Z') ? '' : 'Z')).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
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

export default function BusMap({ buses, stops = [], focusBusId, height = 'h-full' }: BusMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';
  const hasValidKey = Boolean(apiKey && !apiKey.startsWith('your-'));

  if (!hasValidKey) {
    return <LeafletBusMap buses={buses} stops={stops} focusBusId={focusBusId} height={height} />;
  }

  return <GoogleBusMap apiKey={apiKey} buses={buses} stops={stops} focusBusId={focusBusId} height={height} />;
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
    <div className={`relative ${height} rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50`}>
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

/**
 * Real interactive OpenStreetMap powered by Leaflet (no API key required).
 */
function LeafletBusMap({ buses, stops = [], focusBusId, height = 'h-full' }: BusMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedRef = useRef(false);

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

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Route polylines
    const routeGroups: Record<number, Stop[]> = {};
    stops.forEach(s => {
      if (!routeGroups[s.route_id]) routeGroups[s.route_id] = [];
      routeGroups[s.route_id].push(s);
    });

    Object.values(routeGroups).forEach((routeStops, idx) => {
      if (routeStops.length < 2) return;
      L.polyline(
        routeStops.map(s => [s.lat, s.lng] as [number, number]),
        {
          color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
          weight: 4,
          opacity: 0.75,
          dashArray: '6, 6',
        }
      ).addTo(group);
    });

    // Stop markers
    stops.forEach(stop => {
      L.circleMarker([stop.lat, stop.lng], {
        radius: 6,
        fillColor: '#0284c7',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.95,
      })
        .bindPopup(`<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>${stop.name}</strong><br/><span style="color:#64748b;">Bus Stop</span></div>`)
        .addTo(group);
    });

    // Live bus markers
    const validBuses = buses.filter(b => b.current_lat != null && b.current_lng != null);
    validBuses.forEach(bus => {
      const isConnected = bus.tracking_status === 'connected';
      const dotColor = isConnected ? '#10b981' : '#ef4444';
      const label = bus.bus_number.split('-').pop() || bus.bus_number;

      const icon = L.divIcon({
        className: '',
        iconSize: [72, 32],
        iconAnchor: [36, 16],
        html: `
          <div style="display:flex;align-items:center;gap:5px;background:#0B1437;color:#fff;padding:4px 10px;border-radius:9999px;font-family:Inter,sans-serif;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(11,20,55,0.35);border:2px solid #fff;white-space:nowrap;">
            <span style="width:7px;height:7px;border-radius:9999px;background:${dotColor};display:inline-block;"></span>
            <span>${label}</span>
          </div>
        `,
      });

      L.marker([bus.current_lat!, bus.current_lng!], { icon })
        .bindPopup(`
          <div style="font-family:Inter,sans-serif;font-size:12px;min-width:150px;">
            <div style="font-weight:700;color:#0f172a;margin-bottom:2px;">${bus.bus_number}</div>
            <div style="color:#475569;margin-bottom:4px;">${bus.route_name}</div>
            <div style="color:#64748b;font-size:11px;">
              Driver: <strong>${bus.driver_name || 'N/A'}</strong><br/>
              Speed: <strong>${bus.current_speed} km/h</strong><br/>
              Status: <strong style="color:${dotColor};">${isConnected ? 'Live' : 'Disconnected'}</strong>
            </div>
          </div>
        `)
        .addTo(group);
    });

    // Focus or auto-fit
    if (focusBusId != null) {
      const focused = validBuses.find(b => b.id === focusBusId);
      if (focused) {
        map.setView([focused.current_lat!, focused.current_lng!], 16, { animate: true });
        return;
      }
    }

    if (!hasFittedRef.current && (validBuses.length > 0 || stops.length > 0)) {
      const pts: [number, number][] = [
        ...validBuses.map(b => [b.current_lat!, b.current_lng!] as [number, number]),
        ...stops.map(s => [s.lat, s.lng] as [number, number]),
      ];
      if (pts.length === 1) {
        map.setView(pts[0], 15);
      } else if (pts.length > 1) {
        map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15 });
      }
      hasFittedRef.current = true;
    }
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
    <div className={`relative ${height} rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-50`}>
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5 bg-white/95 backdrop-blur-sm border border-slate-200/80 rounded-full px-3 py-1 text-xs font-semibold text-slate-800 shadow-xs pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
        {buses.filter(b => b.tracking_status === 'connected').length} live
      </div>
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
