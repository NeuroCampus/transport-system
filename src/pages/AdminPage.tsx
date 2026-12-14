import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { TripAttendanceModal, formatTripDuration } from '@/components/common/TripAttendanceModal';
import BusMap from '@/components/bus-map';
import { useMultiRealtime } from '@/hooks/use-realtime';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import {
  Bus, Users, MapPin, Bell, CheckCircle, XCircle,
  Shield, BatteryLow, Clock, RefreshCw, Navigation,
  Plus, Trash2, ArrowUp, ArrowDown, Search, Pencil, Eye
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  fetchAdminStats, fetchBuses, fetchRoutesAndStops, fetchDrivers,
  fetchAlerts, fetchTrips, markAlertRead as apiMarkAlertRead,
  createRoute, updateRoute, deleteRoute, createStop, updateStop, updateStopOrder, deleteStop,
  createBus, updateBus, deleteBus,
  fetchAllUsers, adminCreateUser, adminUpdateUserProfile, adminDeleteUser,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import { toast } from 'sonner';
import {
  formatDateTime12,
  validateEmail,
  validateAndFormatPhone,
  validateStopInputs,
  validateBusInputs,
} from '@/lib/utils';

let adminCache: {
  stats: any;
  buses: any[];
  drivers: any[];
  allUsers: any[];
  routes: any[];
  stops: any[];
  alerts: any[];
  allTrips: any[];
} | null = null;

const MOCK_CHART_DATA = [
  { time: '6AM', students: 12, trips: 1 },
  { time: '7AM', students: 38, trips: 3 },
  { time: '8AM', students: 82, trips: 3 },
  { time: '9AM', students: 45, trips: 2 },
  { time: '10AM', students: 18, trips: 1 },
  { time: '11AM', students: 8, trips: 1 },
  { time: '12PM', students: 22, trips: 2 },
  { time: '1PM', students: 55, trips: 3 },
  { time: '2PM', students: 40, trips: 2 },
  { time: '3PM', students: 28, trips: 2 },
  { time: '4PM', students: 65, trips: 3 },
  { time: '5PM', students: 90, trips: 3 },
];

const ALERT_ICON: Record<string, any> = {
  sos_driver: Shield, sos_student: Shield, device_failure: XCircle,
  low_battery: BatteryLow, delay: Clock, geofence: MapPin, info: Bell,
};

type Tab = 'overview' | 'fleet' | 'routes' | 'users' | 'alerts' | 'trips';

function timeAgo(ts: string | null): string {
  if (!ts) return 'Never';
  const normalized = ts.endsWith('Z') || ts.includes('+') ? ts : `${ts}Z`;
  const ms = new Date(normalized).getTime();
  if (Number.isNaN(ms)) return 'Never';
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = (searchParams.get('tab') as Tab) || 'overview';
  const tab: Tab = ['overview', 'fleet', 'routes', 'users', 'alerts', 'trips'].includes(tabParam) ? tabParam : 'overview';

  const { user, authLoading } = useAuth();
  const [stats, setStats] = useState<any>(adminCache?.stats ?? null);
  const [buses, setBuses] = useState<any[]>(adminCache?.buses ?? []);
  const [drivers, setDrivers] = useState<any[]>(adminCache?.drivers ?? []);
  const [allUsers, setAllUsers] = useState<any[]>(adminCache?.allUsers ?? []);
  const [userParentEmail, setUserParentEmail] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRole, setUserRole] = useState<'driver' | 'student' | 'transport_head' | 'admin'>('driver');
  const [userPhone, setUserPhone] = useState('');
  const [userRouteId, setUserRouteId] = useState('none');
  const [savingUser, setSavingUser] = useState(false);
  const [routes, setRoutes] = useState<any[]>(adminCache?.routes ?? []);
  const [stops, setStops] = useState<any[]>(adminCache?.stops ?? []);
  const [alerts, setAlerts] = useState<any[]>(adminCache?.alerts ?? []);
  const [allTrips, setAllTrips] = useState<any[]>(adminCache?.allTrips ?? []);
  const [selectedDriverFilter, setSelectedDriverFilter] = useState<string>('all');
  const [selectedTripForReport, setSelectedTripForReport] = useState<any | null>(null);
  const [trackingBusId, setTrackingBusId] = useState<number | null>(null);
  const [loading, setLoading] = useState(!adminCache);
  const [refreshing, setRefreshing] = useState(false);

  // Route & Stop Management state
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [routeDialogOpen, setRouteDialogOpen] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteDesc, setNewRouteDesc] = useState('');
  const [newRouteColor, setNewRouteColor] = useState('#0D9488');
  const [stopName, setStopName] = useState('');
  const [stopLat, setStopLat] = useState('');
  const [stopLng, setStopLng] = useState('');
  const [stopRadius, setStopRadius] = useState('100');
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeSuggestions, setPlaceSuggestions] = useState<{ label: string; sublabel: string; lat: number; lng: number }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [savingRoute, setSavingRoute] = useState(false);
  const skipNextAutocompleteRef = useRef(false);

  // Bus Add/Edit Dialog state
  const [busDialogOpen, setBusDialogOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<any | null>(null);
  const [busNumber, setBusNumber] = useState('');
  const [busModel, setBusModel] = useState('Standard Bus');
  const [busCapacity, setBusCapacity] = useState('45');
  const [busDriverId, setBusDriverId] = useState<string>('none');
  const [busRouteId, setBusRouteId] = useState<string>('none');
  const [busStatus, setBusStatus] = useState<'active' | 'inactive' | 'maintenance'>('active');
  const [savingBus, setSavingBus] = useState(false);
  const [editFleetMode, setEditFleetMode] = useState(false);

  // Edit Route / Edit Stop Dialog state
  const [editingRouteId, setEditingRouteId] = useState<number | null>(null);
  const [editStopDialog, setEditStopDialog] = useState<any | null>(null);
  const [editStopName, setEditStopName] = useState('');
  const [editStopLat, setEditStopLat] = useState('');
  const [editStopLng, setEditStopLng] = useState('');
  const [editStopRadius, setEditStopRadius] = useState('100');
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'bus' | 'route' | 'stop' | 'user';
    id: number | string;
    label: string;
  } | null>(null);
  const [confirmEditAction, setConfirmEditAction] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    if (user.role === 'student') { navigate('/student'); return; }
    if (user.role === 'driver') { navigate('/driver'); return; }
    if (user.role === 'parent') { navigate('/student'); return; }
  }, [authLoading, user, navigate]);

  const fetchAll = useCallback(async () => {
    if (!user) return;
    const [statsData, busesData, driversData, usersData, routeData, alertsData, tripsData] = await Promise.all([
      fetchAdminStats(),
      fetchBuses(),
      fetchDrivers(),
      fetchAllUsers(),
      fetchRoutesAndStops(),
      fetchAlerts(),
      fetchTrips(user, 'all', 100),
    ]);
    adminCache = {
      stats: statsData,
      buses: busesData,
      drivers: driversData,
      allUsers: usersData,
      routes: routeData.routes || [],
      stops: routeData.stops || [],
      alerts: alertsData,
      allTrips: tripsData,
    };
    setStats(statsData);
    setBuses(busesData);
    setDrivers(driversData);
    setAllUsers(usersData);
    setRoutes(routeData.routes || []);
    setStops(routeData.stops || []);
    setAlerts(alertsData);
    setAllTrips(tripsData);
    setSelectedRouteId(prev =>
      prev && (routeData.routes || []).some((r: any) => String(r.id) === prev) ? prev : ''
    );
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (!adminCache) setLoading(true);
    fetchAll().finally(() => setLoading(false));
    const i = setInterval(fetchAll, 30_000);
    return () => clearInterval(i);
  }, [user, fetchAll]);

  useMultiRealtime(
    [{ table: 'buses' }, { table: 'trips' }, { table: 'locations', event: 'INSERT' }, { table: 'alerts', event: 'INSERT' }, { table: 'attendance', event: 'INSERT' }],
    () => { if (user) fetchAll(); },
    !!user
  );

  const markAlertRead = async (id: number) => {
    await apiMarkAlertRead(id);
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, is_read: true } : a));
    if (stats) setStats((prev: any) => prev ? { ...prev, unreadAlerts: Math.max(0, prev.unreadAlerts - 1) } : prev);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  const routeStops = stops
    .filter(s => String(s.route_id) === selectedRouteId)
    .sort((a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0));

  const stopRowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const prevStopTopsRef = useRef<Record<number, number> | null>(null);
  const [movingStopId, setMovingStopId] = useState<number | null>(null);

  useLayoutEffect(() => {
    const prevTops = prevStopTopsRef.current;
    if (!prevTops) return;
    prevStopTopsRef.current = null;

    for (const s of routeStops) {
      const el = stopRowRefs.current[s.id];
      const oldTop = prevTops[s.id];
      if (!el || oldTop === undefined) continue;
      const newTop = el.getBoundingClientRect().top;
      const deltaY = oldTop - newTop;
      if (deltaY !== 0) {
        el.style.transition = 'none';
        el.style.transform = `translateY(${deltaY}px)`;
        el.style.zIndex = s.id === movingStopId ? '10' : '1';
        void el.offsetHeight;
        requestAnimationFrame(() => {
          el.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';
          el.style.transform = 'translateY(0)';
        });
      }
    }
  }, [routeStops, movingStopId]);

  const openAddBus = () => {
    setEditingBus(null);
    setBusNumber('');
    setBusModel('Standard Bus');
    setBusCapacity('45');
    setBusDriverId('none');
    setBusRouteId('none');
    setBusStatus('active');
    setBusDialogOpen(true);
  };

  const openEditBus = (b: any) => {
    setEditingBus(b);
    setBusNumber(b.number || '');
    setBusModel(b.model || 'Standard Bus');
    setBusCapacity(String(b.capacity ?? 45));
    setBusDriverId(b.driver_id || 'none');
    setBusRouteId(b.route_id ? String(b.route_id) : 'none');
    setBusStatus(b.status || 'active');
    setBusDialogOpen(true);
  };

  const executeSaveBus = async () => {
    setSavingBus(true);
    try {
      const payload = {
        number: busNumber.trim(),
        model: busModel.trim() || 'Standard Bus',
        capacity: parseInt(busCapacity, 10) || 45,
        driver_id: busDriverId === 'none' ? null : busDriverId,
        route_id: busRouteId === 'none' ? null : Number(busRouteId),
        status: busStatus,
      };
      if (editingBus) {
        await updateBus(editingBus.id, payload);
        toast.success('Bus updated!');
      } else {
        await createBus(payload);
        toast.success('Bus added!');
      }
      setBusDialogOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save bus');
    } finally {
      setSavingBus(false);
    }
  };

  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    const busErr = validateBusInputs(busNumber, busCapacity);
    if (busErr) {
      toast.error(busErr);
      return;
    }
    if (editingBus) {
      setConfirmEditAction({
        title: `Save changes to Bus ${busNumber.trim()}?`,
        description: 'This will update the bus details and driver/route assignment.',
        onConfirm: executeSaveBus,
      });
      return;
    }
    await executeSaveBus();
  };

  const handleInlineBusUpdate = (busId: number, patch: Parameters<typeof updateBus>[1], label: string, busLabel = 'this bus') => {
    setConfirmEditAction({
      title: `Update ${busLabel}?`,
      description: `Confirm applying this change (${label.replace('!', '')}).`,
      onConfirm: async () => {
        try {
          await updateBus(busId, patch);
          await fetchAll();
          toast.success(label);
        } catch (err: any) {
          toast.error(err?.message || 'Update failed');
        }
      },
    });
  };

  const handleDeleteBus = async (busId: number) => {
    try {
      await deleteBus(busId);
      await fetchAll();
      toast.success('Bus deleted');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete bus');
    }
  };

  const executeSaveRoute = async () => {
    setSavingRoute(true);
    try {
      if (editingRouteId) {
        await updateRoute(editingRouteId, { name: newRouteName.trim(), description: newRouteDesc.trim(), color: newRouteColor });
        toast.success('Route updated!');
      } else {
        const created = await createRoute({ name: newRouteName.trim(), description: newRouteDesc.trim(), color: newRouteColor });
        setSelectedRouteId(String(created.id));
        toast.success('Route created!');
      }
      setEditingRouteId(null);
      setNewRouteName('');
      setNewRouteDesc('');
      setRouteDialogOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save route');
    } finally {
      setSavingRoute(false);
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRouteName.trim().length < 2) {
      toast.error('Route name must be at least 2 characters.');
      return;
    }
    if (editingRouteId) {
      setConfirmEditAction({
        title: `Save changes to ${newRouteName.trim()}?`,
        description: 'This will update the route name, description, and map color.',
        onConfirm: executeSaveRoute,
      });
      return;
    }
    await executeSaveRoute();
  };

  const openEditStop = (s: any) => {
    setEditStopDialog(s);
    setEditStopName(s.name || '');
    setEditStopLat(String(s.lat ?? ''));
    setEditStopLng(String(s.lng ?? ''));
    setEditStopRadius(String(s.radius ?? 100));
  };

  const handleSaveEditStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStopDialog) return;
    const stopErr = validateStopInputs(editStopName, editStopLat, editStopLng, editStopRadius);
    if (stopErr) {
      toast.error(stopErr);
      return;
    }
    const latNum = parseFloat(editStopLat);
    const lngNum = parseFloat(editStopLng);
    setConfirmEditAction({
      title: `Save changes to Stop "${editStopName.trim()}"?`,
      description: 'This will update the stop name, coordinates, and geofence radius.',
      onConfirm: async () => {
        try {
          await updateStop(editStopDialog.id, {
            name: editStopName.trim(),
            lat: latNum,
            lng: lngNum,
            radius: parseInt(editStopRadius, 10) || 100,
          });
          setEditStopDialog(null);
          await fetchAll();
          toast.success('Stop updated!');
        } catch (err: any) {
          toast.error(err?.message || 'Failed to update stop');
        }
      },
    });
  };

  const handleDeleteRoute = async (id: number) => {
    try {
      await deleteRoute(id);
      await fetchAll();
      toast.success('Route deleted');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete route');
    }
  };

  // Place autocomplete: Geoapify (when VITE_GEOAPIFY_API_KEY is set) -> Photon + Nominatim fallback
  useEffect(() => {
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }
    const q = placeQuery.trim();
    if (q.length < 2) {
      setPlaceSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingPlace(true);
      let items: { label: string; sublabel: string; lat: number; lng: number }[] = [];
      const geoapifyKey = import.meta.env.VITE_GEOAPIFY_API_KEY ?? '';

      if (geoapifyKey && !geoapifyKey.startsWith('your-')) {
        try {
          const res = await fetch(
            `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(q)}&filter=rect:74.0,11.5,78.6,18.6&bias=proximity:77.5946,12.9716&limit=8&apiKey=${encodeURIComponent(geoapifyKey)}`
          );
          if (res.ok) {
            const data = await res.json();
            items = (data?.features ?? []).map((f: any) => {
              const p = f.properties || {};
              return {
                label: p.name || p.address_line1 || p.street || q,
                sublabel: p.formatted || [p.address_line2, p.city, p.state, p.country].filter(Boolean).join(', '),
                lat: p.lat ?? f.geometry?.coordinates?.[1],
                lng: p.lon ?? f.geometry?.coordinates?.[0],
              };
            });
          }
        } catch {
          /* fallback below */
        }
      }

      if (items.length === 0 && !cancelled) {
        const [photonRes, nomRes] = await Promise.allSettled([
          fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=12.9716&lon=77.5946&bbox=74.0,11.5,78.6,18.6`),
          fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=in&viewbox=74.0,18.6,78.6,11.5&bounded=0&q=${encodeURIComponent(q)}`),
        ]);

        const seen = new Set<string>();
        const pushUnique = (item: { label: string; sublabel: string; lat: number; lng: number }) => {
          const key = `${item.label.toLowerCase()}:${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
          if (!seen.has(key)) {
            seen.add(key);
            items.push(item);
          }
        };

        if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
          const data = await photonRes.value.json();
          for (const f of data?.features ?? []) {
            const p = f.properties || {};
            const [lng, lat] = f.geometry?.coordinates || [0, 0];
            const label = p.name || p.street || p.city || q;
            const sublabel = [p.street !== label ? p.street : null, p.city || p.town || p.village, p.state, p.country]
              .filter(Boolean)
              .join(', ');
            pushUnique({ label, sublabel, lat, lng });
          }
        }

        if (nomRes.status === 'fulfilled' && nomRes.value.ok) {
          const results = await nomRes.value.json();
          for (const r of results ?? []) {
            const parts = String(r.display_name || '').split(',').map((s: string) => s.trim());
            pushUnique({
              label: parts[0] || q,
              sublabel: parts.slice(1, 5).join(', '),
              lat: Number(r.lat),
              lng: Number(r.lon),
            });
          }
        }
      }

      if (!cancelled) {
        items.sort((a, b) => {
          const aKa = /karnataka|bengaluru|bangalore/i.test(a.sublabel) ? 0 : 1;
          const bKa = /karnataka|bengaluru|bangalore/i.test(b.sublabel) ? 0 : 1;
          return aKa - bKa;
        });
        setPlaceSuggestions(items.slice(0, 8));
        setShowSuggestions(true);
        setSearchingPlace(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [placeQuery]);

  const selectPlaceSuggestion = (item: { label: string; sublabel: string; lat: number; lng: number }) => {
    skipNextAutocompleteRef.current = true;
    setPlaceQuery(item.label);
    setStopName(item.label);
    setStopLat(item.lat.toFixed(6));
    setStopLng(item.lng.toFixed(6));
    setShowSuggestions(false);
    toast.success(`Selected ${item.label}`);
  };

  const handleSearchPlace = async () => {
    if (!placeQuery.trim()) return;
    if (placeSuggestions.length > 0) {
      selectPlaceSuggestion(placeSuggestions[0]);
      return;
    }
    setSearchingPlace(true);
    try {
      const geoapifyKey = import.meta.env.VITE_GEOAPIFY_API_KEY ?? '';
      if (geoapifyKey && !geoapifyKey.startsWith('your-')) {
        const res = await fetch(
          `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(placeQuery.trim())}&filter=rect:74.0,11.5,78.6,18.6&bias=proximity:77.5946,12.9716&limit=5&apiKey=${encodeURIComponent(geoapifyKey)}`
        );
        if (res.ok) {
          const data = await res.json();
          const items = (data?.features ?? []).map((f: any) => {
            const p = f.properties || {};
            return {
              label: p.name || p.address_line1 || p.street || placeQuery.trim(),
              sublabel: p.formatted || [p.address_line2, p.city, p.state, p.country].filter(Boolean).join(', '),
              lat: p.lat ?? f.geometry?.coordinates?.[1],
              lng: p.lon ?? f.geometry?.coordinates?.[0],
            };
          });
          if (items.length > 0) {
            setPlaceSuggestions(items);
            setShowSuggestions(true);
            return;
          }
        }
      }
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&viewbox=74.0,18.6,78.6,11.5&bounded=1&q=${encodeURIComponent(placeQuery.trim())}`
      );
      const results = await res.json();
      if (results?.length > 0) {
        const items = results.map((r: any) => {
          const parts = String(r.display_name || '').split(',').map((s: string) => s.trim());
          return {
            label: parts[0] || placeQuery.trim(),
            sublabel: parts.slice(1, 4).join(', '),
            lat: Number(r.lat),
            lng: Number(r.lon),
          };
        });
        setPlaceSuggestions(items);
        setShowSuggestions(true);
      } else {
        toast.error('Place not found. Try clicking directly on the map.');
      }
    } catch {
      toast.error('Search failed');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleAddStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRouteId) {
      toast.error('Please choose a route first.');
      return;
    }
    const stopErr = validateStopInputs(stopName, stopLat, stopLng, stopRadius);
    if (stopErr) {
      toast.error(stopErr);
      return;
    }
    const latNum = parseFloat(stopLat);
    const lngNum = parseFloat(stopLng);
    try {
      const nextOrder = routeStops.length > 0 ? Math.max(...routeStops.map(s => s.stop_order ?? 0)) + 1 : 1;
      await createStop({
        route_id: Number(selectedRouteId),
        name: stopName.trim(),
        lat: latNum,
        lng: lngNum,
        stop_order: nextOrder,
        radius: parseInt(stopRadius, 10) || 100,
      });
      setStopName('');
      setStopLat('');
      setStopLng('');
      setPlaceQuery('');
      await fetchAll();
      toast.success('Stop added to route!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add stop');
    }
  };

  const handleMoveStop = async (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= routeStops.length) return;

    const tops: Record<number, number> = {};
    for (const s of routeStops) {
      const el = stopRowRefs.current[s.id];
      if (el) tops[s.id] = el.getBoundingClientRect().top;
    }
    prevStopTopsRef.current = tops;

    const reordered = [...routeStops];
    [reordered[index], reordered[targetIdx]] = [reordered[targetIdx], reordered[index]];
    const movedId = reordered[targetIdx].id;
    const orderMap = new Map(reordered.map((s, idx) => [s.id, idx + 1]));
    const prevStops = stops;

    setMovingStopId(movedId);
    setStops(curr =>
      curr.map(s => (orderMap.has(s.id) ? { ...s, stop_order: orderMap.get(s.id)! } : s))
    );
    setTimeout(() => setMovingStopId(id => (id === movedId ? null : id)), 350);

    try {
      await Promise.all(
        reordered.map((stop, idx) =>
          stop.stop_order !== idx + 1 ? updateStopOrder(stop.id, idx + 1) : Promise.resolve()
        )
      );
    } catch (err: any) {
      setStops(prevStops);
      toast.error(err?.message || 'Reorder failed');
    }
  };

  const handleDeleteStop = async (stopId: number) => {
    try {
      await deleteStop(stopId);
      await fetchAll();
      toast.success('Stop removed');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove stop');
    }
  };

  const openAddUser = () => {
    setEditingUser(null);
    setUserName('');
    setUserEmail('');
    setUserPassword('');
    setUserRole('driver');
    setUserPhone('');
    setUserParentEmail('');
    setUserRouteId('none');
    setUserDialogOpen(true);
  };

  const openEditUser = (u: any) => {
    setEditingUser(u);
    setUserName(u.name || '');
    setUserEmail(u.email || '');
    setUserPassword('');
    setUserRole(u.role === 'parent' ? 'student' : (u.role || 'student'));
    setUserPhone(u.phone || '');
    setUserParentEmail(u.parent_email || '');
    setUserRouteId(u.route_id ? String(u.route_id) : 'none');
    setUserDialogOpen(true);
  };

  const executeSaveUser = async (normalizedPhone: string | null) => {
    setSavingUser(true);
    try {
      const normalizedParentEmail =
        userRole === 'student' && userParentEmail.trim() ? userParentEmail.trim().toLowerCase() : null;
      if (editingUser) {
        await adminUpdateUserProfile(editingUser.id, {
          name: userName.trim(),
          role: userRole,
          phone: normalizedPhone,
          parent_email: normalizedParentEmail,
          route_id: userRouteId === 'none' ? null : Number(userRouteId),
        });
        toast.success('User updated!');
      } else {
        await adminCreateUser({
          name: userName.trim(),
          email: userEmail.trim(),
          password: userPassword,
          role: userRole,
          phone: normalizedPhone ?? undefined,
          parent_email: normalizedParentEmail,
          route_id: userRouteId === 'none' ? null : Number(userRouteId),
        });
        toast.success('User account created!');
      }
      setUserDialogOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save user');
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userName.trim().length < 2) {
      toast.error('Full name must be at least 2 characters.');
      return;
    }
    if (!editingUser) {
      const emailErr = validateEmail(userEmail);
      if (emailErr) {
        toast.error(emailErr);
        return;
      }
      if (userPassword.length < 6) {
        toast.error('Password must be at least 6 characters.');
        return;
      }
    }
    const phoneCheck = validateAndFormatPhone(userPhone);
    if (!phoneCheck.valid) {
      toast.error(phoneCheck.error || 'Invalid phone number.');
      return;
    }
    if (userRole === 'student' && userParentEmail.trim()) {
      const parentErr = validateEmail(userParentEmail);
      if (parentErr) {
        toast.error(`Parent email: ${parentErr}`);
        return;
      }
      const loginEmail = (editingUser ? editingUser.email : userEmail).trim().toLowerCase();
      if (loginEmail && userParentEmail.trim().toLowerCase() === loginEmail) {
        toast.error('Parent email cannot be the same as the student login email.');
        return;
      }
    }
    if (editingUser) {
      setConfirmEditAction({
        title: `Save changes to ${userName.trim()}?`,
        description: 'This will update the user profile, role, phone, and route.',
        onConfirm: () => executeSaveUser(phoneCheck.formatted),
      });
      return;
    }
    await executeSaveUser(phoneCheck.formatted);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, id } = deleteTarget;
    setDeleteTarget(null);
    if (type === 'bus') await handleDeleteBus(Number(id));
    else if (type === 'route') await handleDeleteRoute(Number(id));
    else if (type === 'stop') await handleDeleteStop(Number(id));
    else if (type === 'user') {
      try {
        await adminDeleteUser(String(id));
        await fetchAll();
        toast.success('User deleted');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to delete user');
      }
    }
  };

  if (authLoading || !user || loading) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell user={user} unreadAlerts={stats?.unreadAlerts ?? 0}>
      {/* Overview */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Hero Banner */}
          <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-1">
                Fleet Operations &amp; Telemetry
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Welcome back, {user.name}!
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                {stats?.activeBuses ?? 0} of {stats?.totalBuses ?? 0} buses currently active across {stats?.totalRoutes ?? 0} campus routes
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => setSearchParams({ tab: 'alerts' })}
                className="bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer"
              >
                Alerts ({stats?.unreadAlerts ?? 0})
              </button>
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="bg-emerald-400 text-teal-950 font-bold rounded-full px-5 py-2 text-xs hover:bg-emerald-300 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh Live
              </button>
            </div>
          </div>

          {/* KPI Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Active Buses"
              value={`${stats?.activeBuses ?? 0} / ${stats?.totalBuses ?? 0}`}
              subtitle={`${stats?.maintenanceBuses ?? 0} maintenance · ${stats?.inactiveBuses ?? 0} inactive`}
              variant="primary"
              icon={<Bus className="w-4 h-4 text-[#0B1437]" />}
            />
            <StatCard
              title="Live Trips Now"
              value={stats?.liveTrips ?? 0}
              subtitle={`${stats?.completedTodayTrips ?? 0} completed today`}
              variant="accent"
              icon={<Navigation className="w-4 h-4 text-sky-900" />}
            />
            <StatCard
              title="Routes & Stops"
              value={stats?.totalRoutes ?? 0}
              subtitle={`${stops.length} mapped bus stops`}
              variant="secondary"
              icon={<MapPin className="w-4 h-4 text-indigo-900" />}
            />
            <StatCard
              title="Unread Alerts"
              value={stats?.unreadAlerts ?? 0}
              subtitle={`${stats?.criticalAlerts ?? 0} critical SOS / battery`}
              variant={stats?.criticalAlerts > 0 ? 'danger' : 'muted'}
              icon={<Bell className="w-4 h-4 text-slate-800" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Live Fleet Map</h2>
                  <p className="text-xs text-slate-500">Real-time bus coordinates &amp; route stops</p>
                </div>
                <StatusBadge status="active" label={`${buses.filter(b => b.tracking_status === 'connected').length} Live`} />
              </div>
              <BusMap
                buses={buses.map(b => ({
                  id: b.id,
                  bus_number: b.number,
                  route_name: b.route_name || 'Unassigned',
                  route_color: b.route_color || '#f59e0b',
                  current_lat: b.current_lat,
                  current_lng: b.current_lng,
                  current_speed: b.current_speed ?? 0,
                  tracking_status: b.tracking_status || 'disconnected',
                  driver_name: b.driver_name || 'N/A',
                  battery_level: b.battery_level,
                  last_seen: b.last_seen,
                }))}
                stops={stops}
                height="h-80"
              />
            </div>

            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col">
              <div className="mb-4">
                <h2 className="text-base font-bold text-slate-900">Hourly Ridership Trend</h2>
                <p className="text-xs text-slate-500">Student boarding distribution across campus hours</p>
              </div>
              <div className="flex-1 min-h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={MOCK_CHART_DATA}>
                    <defs>
                      <linearGradient id="hmsBlueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0B1437" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#0B1437" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#fff' }} />
                    <Area type="monotone" dataKey="students" stroke="#0B1437" strokeWidth={2.5} fill="url(#hmsBlueGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="mb-4">
                <h2 className="text-base font-bold text-slate-900">Trips Per Hour</h2>
                <p className="text-xs text-slate-500">Scheduled &amp; active campus dispatches</p>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={MOCK_CHART_DATA}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#fff' }} />
                    <Bar dataKey="trips" fill="#0D9488" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900">Recent Trips</h2>
                <button
                  onClick={() => setSearchParams({ tab: 'fleet' })}
                  className="text-xs font-bold text-[#0B1437] hover:underline"
                >
                  View Full Fleet →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 pr-4">Bus</th>
                      <th className="py-2.5 pr-4">Driver</th>
                      <th className="py-2.5 pr-4">Route</th>
                      <th className="py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(stats?.recentTrips || []).map((t: any) => (
                      <tr key={t.id} className="hover:bg-slate-50/80">
                        <td className="py-3 pr-4 font-bold text-slate-900">{t.bus_number || '—'}</td>
                        <td className="py-3 pr-4 text-slate-600">{t.driver_name || '—'}</td>
                        <td className="py-3 pr-4 text-slate-600">{t.route_name || '—'}</td>
                        <td className="py-3"><StatusBadge status={t.status || 'active'} /></td>
                      </tr>
                    ))}
                    {(!stats?.recentTrips || stats.recentTrips.length === 0) && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400 text-sm">No trips recorded yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fleet Tab */}
      {tab === 'fleet' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-slate-900">Fleet Directory ({buses.length})</h2>
              <p className="text-xs text-slate-500">
                {editFleetMode ? 'Editing enabled — change driver, route, or status below' : 'Click Edit to assign drivers, routes, or modify buses'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditFleetMode(v => !v)}
                className={`font-bold rounded-full px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer transition-all ${
                  editFleetMode
                    ? 'bg-emerald-400 text-teal-950 hover:bg-emerald-300'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {editFleetMode ? <CheckCircle className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                {editFleetMode ? 'Done Editing' : 'Edit'}
              </button>
              <button
                type="button"
                onClick={openAddBus}
                className="bg-[#0B1437] text-white font-bold rounded-full px-4 py-2 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Bus
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-5 py-3">Bus</th>
                  <th className="px-5 py-3">Assigned Driver</th>
                  <th className="px-5 py-3">Assigned Route</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Tracking</th>
                  <th className="px-5 py-3">Last Seen</th>
                  {editFleetMode && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {buses.map(b => (
                  <tr key={b.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">{b.number}</div>
                      <div className="text-[11px] text-slate-400">{b.model || 'Standard Bus'} · {b.capacity ?? 45} seats</div>
                    </td>
                    <td className="px-5 py-3.5">
                      {editFleetMode ? (
                        <Select
                          value={b.driver_id || 'none'}
                          onValueChange={(val) =>
                            handleInlineBusUpdate(b.id, { driver_id: val === 'none' ? null : val }, 'Driver updated!')
                          }
                        >
                          <SelectTrigger className="w-44 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold">
                            <SelectValue placeholder="Unassigned" />
                          </SelectTrigger>
                          <SelectContent className="rounded-2xl bg-white border-slate-200">
                            <SelectItem value="none">Unassigned</SelectItem>
                            {drivers.map((d: any) => (
                              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : b.driver_name ? (
                        <span className="text-slate-700 font-medium">{b.driver_name}</span>
                      ) : (
                        <StatusBadge status="unassigned" />
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {editFleetMode ? (
                        <Select
                          value={b.route_id ? String(b.route_id) : 'none'}
                          onValueChange={(val) =>
                            handleInlineBusUpdate(b.id, { route_id: val === 'none' ? null : Number(val) }, 'Route assigned!')
                          }
                        >
                          <SelectTrigger className="w-48 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold">
                            <SelectValue placeholder="Unassigned" />
                          </SelectTrigger>
                          <SelectContent className="rounded-2xl bg-white border-slate-200">
                            <SelectItem value="none">Unassigned</SelectItem>
                            {routes.map((r: any) => (
                              <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : b.route_name ? (
                        <span className="text-slate-700 font-medium">{b.route_name}</span>
                      ) : (
                        <StatusBadge status="unassigned" />
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {editFleetMode ? (
                        <Select
                          value={b.status || 'active'}
                          onValueChange={(val) =>
                            handleInlineBusUpdate(b.id, { status: val as 'active' | 'inactive' | 'maintenance' }, 'Bus status updated!')
                          }
                        >
                          <SelectTrigger className="w-32 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-2xl bg-white border-slate-200">
                            <SelectItem value="active">
                              <span className="inline-flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500" />Active</span>
                            </SelectItem>
                            <SelectItem value="maintenance">
                              <span className="inline-flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-amber-500" />Maintenance</span>
                            </SelectItem>
                            <SelectItem value="inactive">
                              <span className="inline-flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-rose-500" />Inactive</span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <StatusBadge status={b.status || 'active'} />
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusBadge status={b.tracking_status || 'offline'} />
                        {(b.active_trip_id || b.tracking_status === 'connected' || b.tracking_status === 'live') && (
                          <button
                            type="button"
                            onClick={() => setTrackingBusId(b.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0B1437] text-white text-[11px] font-bold hover:bg-[#111f54] transition-colors cursor-pointer"
                          >
                            <Navigation className="w-3 h-3" />
                            Track Live
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 text-xs">{timeAgo(b.last_seen)}</td>
                    {editFleetMode && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditBus(b)}
                            className="p-1.5 rounded-full text-slate-500 hover:text-[#0B1437] hover:bg-slate-100 cursor-pointer"
                            title="Edit bus"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'bus', id: b.id, label: `Bus ${b.number}` })}
                            className="p-1.5 rounded-full text-rose-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete bus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Routes & Stops Tab */}
      {tab === 'routes' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Routes &amp; Stop Ordering</h2>
                <p className="text-xs text-slate-500">Select a route, click the map or search a place to add stops in pickup order</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {routes.length > 0 && (
                <Select
                  value={selectedRouteId}
                  onValueChange={(val) => {
                    setSelectedRouteId(val);
                    setStopName('');
                    setStopLat('');
                    setStopLng('');
                    setPlaceQuery('');
                    setPlaceSuggestions([]);
                  }}
                >
                  <SelectTrigger className="w-56 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold">
                    <SelectValue placeholder="Choose route" />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl bg-white border-slate-200">
                    {routes.map((r: any) => (
                      <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingRouteId(null);
                  setNewRouteName('');
                  setNewRouteDesc('');
                  setNewRouteColor('#0D9488');
                  setRouteDialogOpen(true);
                }}
                className="bg-[#0B1437] text-white font-bold rounded-full px-4 py-2 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Route
              </button>
              {selectedRouteId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const current = routes.find((r: any) => String(r.id) === selectedRouteId);
                      if (!current) return;
                      setEditingRouteId(current.id);
                      setNewRouteName(current.name || '');
                      setNewRouteDesc(current.description || '');
                      setNewRouteColor(current.color || '#0D9488');
                      setRouteDialogOpen(true);
                    }}
                    className="bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold rounded-full px-3.5 py-2 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Route
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const current = routes.find((r: any) => String(r.id) === selectedRouteId);
                      setDeleteTarget({ type: 'route', id: Number(selectedRouteId), label: current?.name || 'this route' });
                    }}
                    className="bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold rounded-full px-3.5 py-2 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Route
                  </button>
                </>
              )}
            </div>
          </div>

          {selectedRouteId ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Map Picker */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between shrink-0">
                <h3 className="text-sm font-bold text-slate-900">Click Map to Pick Stop Coordinates</h3>
                <span className="text-xs text-slate-500">{routeStops.length} stops on route</span>
              </div>
              <div className="flex-1 min-h-[380px]">
                <BusMap
                  key={selectedRouteId}
                  buses={[]}
                  stops={routeStops}
                  height="h-full"
                  previewStop={stopLat && stopLng ? { lat: parseFloat(stopLat), lng: parseFloat(stopLng), name: stopName || placeQuery } : null}
                  onMapClick={(lat, lng) => {
                    setStopLat(lat.toFixed(6));
                    setStopLng(lng.toFixed(6));
                    toast.info(`Picked coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
                  }}
                />
              </div>
            </div>

            {/* Add Stop Form & Ordered List */}
            <div className="lg:col-span-5 space-y-6">
              <form onSubmit={handleAddStop} className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Add Stop to Route</h3>
                <div className="relative">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={placeQuery}
                      onChange={e => { setPlaceQuery(e.target.value); setShowSuggestions(true); }}
                      onFocus={() => { if (placeSuggestions.length > 0) setShowSuggestions(true); }}
                      placeholder="Search place (e.g. Majestic Bus Stand)"
                      className="flex-1 px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#0B1437]"
                    />
                    <button
                      type="button"
                      onClick={handleSearchPlace}
                      disabled={searchingPlace}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-full px-3.5 py-2 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      {searchingPlace ? '...' : 'Find'}
                    </button>
                  </div>
                  {showSuggestions && placeQuery.trim().length >= 2 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                      {searchingPlace && placeSuggestions.length === 0 && (
                        <div className="px-3.5 py-3 text-xs text-slate-500">Searching places in Karnataka…</div>
                      )}
                      {!searchingPlace && placeSuggestions.length === 0 && (
                        <div className="px-3.5 py-3 text-xs text-slate-400">No places found. Try another name or click on the map.</div>
                      )}
                      {placeSuggestions.map((item, idx) => (
                        <button
                          key={`${item.lat}-${item.lng}-${idx}`}
                          type="button"
                          onClick={() => selectPlaceSuggestion(item)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-start gap-2.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#0B1437] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">{item.label}</div>
                            {item.sublabel && (
                              <div className="text-[11px] text-slate-500 truncate">{item.sublabel}</div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  type="text"
                  value={stopName}
                  onChange={e => setStopName(e.target.value)}
                  placeholder="Stop Name (e.g. North Gate)"
                  required
                  className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#0B1437]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="any"
                    value={stopLat}
                    onChange={e => setStopLat(e.target.value)}
                    placeholder="Latitude"
                    required
                    className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    step="any"
                    value={stopLng}
                    onChange={e => setStopLng(e.target.value)}
                    placeholder="Longitude"
                    required
                    className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    value={stopRadius}
                    onChange={e => setStopRadius(e.target.value)}
                    placeholder="Radius (m)"
                    className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!selectedRouteId}
                  className="w-full bg-emerald-400 text-teal-950 font-bold rounded-full py-2.5 text-xs hover:bg-emerald-300 transition-all cursor-pointer"
                >
                  + Add Stop (#{routeStops.length + 1})
                </button>
              </form>

              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Stop Sequence (1 → {routeStops.length})</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {routeStops.map((s: any, idx: number) => (
                    <div
                      key={s.id}
                      ref={el => { stopRowRefs.current[s.id] = el; }}
                      onTransitionEnd={e => {
                        if (e.propertyName === 'transform') {
                          e.currentTarget.style.zIndex = '';
                        }
                      }}
                      className={`relative flex items-center justify-between p-3 rounded-2xl border transition-colors duration-300 ${
                        movingStopId === s.id
                          ? 'bg-emerald-50/90 border-emerald-300 shadow-sm'
                          : 'bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#0B1437] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{s.name}</div>
                          <div className="text-[10px] text-slate-500">{s.lat.toFixed(4)}, {s.lng.toFixed(4)} · {s.radius || 100}m</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => handleMoveStop(idx, -1)} disabled={idx === 0} className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleMoveStop(idx, 1)} disabled={idx === routeStops.length - 1} className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => openEditStop(s)} className="p-1 text-slate-500 hover:text-[#0B1437] cursor-pointer" title="Edit stop">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => setDeleteTarget({ type: 'stop', id: s.id, label: `Stop "${s.name}"` })} className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer" title="Delete stop">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {routeStops.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">No stops on this route yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <MapPin className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Choose a Route</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Select a route from the dropdown above to view its map, add stops, or reorder pickup sequence — or click <span className="font-semibold text-slate-700">New Route</span> to create one.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Users & Drivers Tab */}
      {tab === 'users' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-slate-900">Users &amp; Drivers ({allUsers.filter(u => u.role !== 'parent').length})</h2>
              <p className="text-xs text-slate-500">Create and manage drivers, students, and staff accounts</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Select value={userRoleFilter} onValueChange={setUserRoleFilter}>
                <SelectTrigger className="h-9 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 px-3.5 min-w-[140px]">
                  <SelectValue placeholder="Filter by role" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="all" className="text-xs font-medium">All Roles</SelectItem>
                  <SelectItem value="driver" className="text-xs font-medium">Driver</SelectItem>
                  <SelectItem value="student" className="text-xs font-medium">Student</SelectItem>
                  <SelectItem value="admin" className="text-xs font-medium">Admin</SelectItem>
                </SelectContent>
              </Select>
              <button
                type="button"
                onClick={openAddUser}
                className="bg-[#0B1437] text-white font-bold rounded-full px-4 py-2 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add User
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Email</th>
                  <th className="px-6 py-3">Role</th>
                  <th className="px-6 py-3">Phone</th>
                  <th className="px-6 py-3">Route</th>
                  <th className="px-6 py-3">Parent Email (Read-Only)</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers
                  .filter(u => u.role !== 'parent' && (userRoleFilter === 'all' || u.role === userRoleFilter))
                  .map(u => {
                    const rName = routes.find((r: any) => r.id === u.route_id)?.name;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td className="px-6 py-3.5 font-bold text-slate-900">{u.name}</td>
                        <td className="px-6 py-3.5 text-slate-600 text-xs">{u.email || '—'}</td>
                        <td className="px-6 py-3.5">
                          <StatusBadge status="info" label={u.role.replace('_', ' ')} />
                        </td>
                        <td className="px-6 py-3.5 text-slate-600 text-xs">{u.phone || '—'}</td>
                        <td className="px-6 py-3.5 text-slate-600 text-xs">{rName || '—'}</td>
                        <td className="px-6 py-3.5 text-xs">
                          {u.role === 'student' ? (
                            u.parent_email ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {u.parent_email}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                              >
                                + Link Parent Email
                              </button>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditUser(u)}
                              className="p-1.5 rounded-full text-slate-500 hover:text-[#0B1437] hover:bg-slate-100 cursor-pointer"
                              title="Edit user"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {u.id !== user.id && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'user', id: u.id, label: `User "${u.name}"` })}
                                className="p-1.5 rounded-full text-rose-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Delete user"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Alerts Tab */}
      {tab === 'alerts' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Alerts &amp; SOS Feed ({alerts.length})</h2>
              <p className="text-xs text-slate-500">Emergency SOS, low battery, and trip notifications</p>
            </div>
          </div>
          <div className="space-y-3">
            {alerts.map(a => {
              const Icon = ALERT_ICON[a.type] || Bell;
              return (
                <div
                  key={a.id}
                  className={`p-4 rounded-2xl border flex items-start justify-between gap-4 ${
                    a.severity === 'critical'
                      ? 'bg-rose-50/70 border-rose-200'
                      : a.severity === 'warning'
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-slate-700" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{a.title}</span>
                        <StatusBadge status={a.severity || 'info'} />
                        {a.bus_number && (
                          <span className="text-xs font-semibold text-slate-500">· {a.bus_number}</span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 mt-0.5">{a.message}</p>
                      <p className="text-xs text-slate-400 mt-1">{timeAgo(a.created_at)}</p>
                    </div>
                  </div>
                  {!a.is_read && (
                    <button
                      onClick={() => markAlertRead(a.id)}
                      className="shrink-0 bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Mark Read
                    </button>
                  )}
                </div>
              );
            })}
            {alerts.length === 0 && (
              <div className="py-12 text-center text-slate-400 text-sm">No alerts recorded.</div>
            )}
          </div>
        </div>
      )}

      {/* Trip History Tab (Driver Filter + Per-Trip Attendance Report) */}
      {tab === 'trips' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Trip History ({allTrips.filter(t => selectedDriverFilter === 'all' || t.driver_id === selectedDriverFilter).length})
              </h2>
              <p className="text-xs text-slate-500">Filter by driver and inspect full Checked In, Checked Out, and Absent reports</p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedDriverFilter} onValueChange={setSelectedDriverFilter}>
                <SelectTrigger className="w-56 rounded-full border-slate-200 bg-slate-50 text-xs font-semibold">
                  <SelectValue placeholder="All Drivers" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="all">All Drivers</SelectItem>
                  {drivers.map((d: any) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-5 py-3">Trip</th>
                  <th className="px-5 py-3">Driver</th>
                  <th className="px-5 py-3">Bus</th>
                  <th className="px-5 py-3">Route</th>
                  <th className="px-5 py-3">Started</th>
                  <th className="px-5 py-3">Ended</th>
                  <th className="px-5 py-3">Duration</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allTrips
                  .filter(t => selectedDriverFilter === 'all' || t.driver_id === selectedDriverFilter)
                  .map((t: any) => (
                    <tr key={t.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5 font-bold text-slate-900">#{t.id}</td>
                      <td className="px-5 py-3.5 font-medium text-slate-800">{t.driver_name || '—'}</td>
                      <td className="px-5 py-3.5 text-slate-700 font-medium">{t.bus_number || '—'}</td>
                      <td className="px-5 py-3.5 text-slate-600">{t.route_name || '—'}</td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs">{formatDateTime12(t.start_time)}</td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs">{t.end_time ? formatDateTime12(t.end_time) : 'In progress'}</td>
                      <td className="px-5 py-3.5 text-slate-700 font-semibold text-xs">{formatTripDuration(t.start_time, t.end_time)}</td>
                      <td className="px-5 py-3.5"><StatusBadge status={t.status || 'completed'} /></td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedTripForReport(t)}
                          className="inline-flex items-center gap-1.5 bg-[#0B1437] text-white hover:bg-[#111f54] rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Report
                        </button>
                      </td>
                    </tr>
                  ))}
                {allTrips.filter(t => selectedDriverFilter === 'all' || t.driver_id === selectedDriverFilter).length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-6 py-10 text-center text-slate-400 text-sm">No trips found for this driver.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TripAttendanceModal trip={selectedTripForReport} onClose={() => setSelectedTripForReport(null)} />

      {/* Create / Edit Route Radix Dialog */}
      <Dialog open={routeDialogOpen} onOpenChange={setRouteDialogOpen}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">{editingRouteId ? 'Edit Bus Route' : 'Create New Bus Route'}</DialogTitle>
            <DialogDescription className="text-slate-500">
              {editingRouteId ? 'Update route name, description, or map color.' : 'Define a new route, then add ordered pickup/drop stops on the map.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRoute} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Route Name</label>
              <input
                type="text"
                value={newRouteName}
                onChange={e => setNewRouteName(e.target.value)}
                placeholder="e.g. Route D - East Campus"
                required
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Description</label>
              <input
                type="text"
                value={newRouteDesc}
                onChange={e => setNewRouteDesc(e.target.value)}
                placeholder="East Gate to Main Campus"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Route Line Color</label>
              <input
                type="color"
                value={newRouteColor}
                onChange={e => setNewRouteColor(e.target.value)}
                className="h-10 w-20 rounded-xl border border-slate-200 cursor-pointer"
              />
            </div>
            <button
              type="submit"
              disabled={savingRoute}
              className="w-full bg-[#0B1437] text-white font-bold rounded-full py-2.5 text-sm hover:bg-[#111f54] cursor-pointer"
            >
              {savingRoute ? 'Saving...' : editingRouteId ? 'Save Route' : 'Create Route'}
            </button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Bus Radix Dialog */}
      <Dialog open={busDialogOpen} onOpenChange={setBusDialogOpen}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">{editingBus ? 'Edit Bus & Assignment' : 'Add New Bus'}</DialogTitle>
            <DialogDescription className="text-slate-500">
              Configure bus details and assign a driver and route.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveBus} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Bus Number</label>
              <input
                type="text"
                value={busNumber}
                onChange={e => setBusNumber(e.target.value)}
                placeholder="KA-01-F-1234"
                required
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Model</label>
                <input
                  type="text"
                  value={busModel}
                  onChange={e => setBusModel(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Capacity</label>
                <input
                  type="number"
                  value={busCapacity}
                  onChange={e => setBusCapacity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Assign Driver</label>
              <Select value={busDriverId} onValueChange={setBusDriverId}>
                <SelectTrigger className="w-full rounded-2xl border-slate-200 bg-slate-50 text-sm">
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="none">Unassigned</SelectItem>
                  {drivers.map((d: any) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Assign Route</label>
              <Select value={busRouteId} onValueChange={setBusRouteId}>
                <SelectTrigger className="w-full rounded-2xl border-slate-200 bg-slate-50 text-sm">
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="none">Unassigned</SelectItem>
                  {routes.map((r: any) => (
                    <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Status</label>
              <Select value={busStatus} onValueChange={(v) => setBusStatus(v as 'active' | 'inactive' | 'maintenance')}>
                <SelectTrigger className="w-full rounded-2xl border-slate-200 bg-slate-50 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="maintenance">Maintenance</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <button
              type="submit"
              disabled={savingBus}
              className="w-full bg-[#0B1437] text-white font-bold rounded-full py-2.5 text-sm hover:bg-[#111f54] cursor-pointer"
            >
              {savingBus ? 'Saving...' : editingBus ? 'Save Changes' : 'Add Bus'}
            </button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Stop Radix Dialog */}
      <Dialog open={!!editStopDialog} onOpenChange={(o) => { if (!o) setEditStopDialog(null); }}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Edit Stop</DialogTitle>
            <DialogDescription className="text-slate-500">
              Update stop name, coordinates, or geofence radius.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEditStop} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Stop Name</label>
              <input
                type="text"
                value={editStopName}
                onChange={e => setEditStopName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Latitude</label>
                <input type="number" step="any" value={editStopLat} onChange={e => setEditStopLat(e.target.value)} required className="w-full px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Longitude</label>
                <input type="number" step="any" value={editStopLng} onChange={e => setEditStopLng(e.target.value)} required className="w-full px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Radius (m)</label>
                <input type="number" value={editStopRadius} onChange={e => setEditStopRadius(e.target.value)} className="w-full px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-sm" />
              </div>
            </div>
            <button type="submit" className="w-full bg-[#0B1437] text-white font-bold rounded-full py-2.5 text-sm hover:bg-[#111f54] cursor-pointer">
              Save Stop
            </button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Edit User Radix Dialog */}
      <Dialog open={userDialogOpen} onOpenChange={setUserDialogOpen}>
        <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900">{editingUser ? 'Edit User' : 'Add New User'}</DialogTitle>
            <DialogDescription className="text-slate-500">
              {editingUser ? 'Update role, phone, or assigned route.' : 'Create a new Driver, Student, or Staff account.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveUser} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Full Name</label>
              <input
                type="text"
                value={userName}
                onChange={e => setUserName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                required
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
              />
            </div>
            {!editingUser && (
              <>
                <div>
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Email</label>
                  <input
                    type="email"
                    value={userEmail}
                    onChange={e => setUserEmail(e.target.value)}
                    placeholder="driver@college.edu"
                    required
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Password</label>
                  <input
                    type="password"
                    value={userPassword}
                    onChange={e => setUserPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    minLength={6}
                    required
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                  />
                </div>
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Role</label>
                <Select
                  value={userRole}
                  onValueChange={(v) => setUserRole(v as any)}
                >
                  <SelectTrigger className="w-full rounded-2xl border-slate-200 bg-slate-50 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-2xl bg-white border-slate-200">
                    <SelectItem value="driver">Driver</SelectItem>
                    <SelectItem value="student">Student</SelectItem>
                    <SelectItem value="transport_head">Transport Head</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Phone</label>
                <input
                  type="tel"
                  value={userPhone}
                  onChange={e => setUserPhone(e.target.value)}
                  placeholder="+91-9000000000"
                  className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">Assigned Route (optional)</label>
              <Select value={userRouteId} onValueChange={setUserRouteId}>
                <SelectTrigger className="w-full rounded-2xl border-slate-200 bg-slate-50 text-sm">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl bg-white border-slate-200">
                  <SelectItem value="none">None</SelectItem>
                  {routes.map((r: any) => (
                    <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {userRole === 'student' && (
              <div>
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1">
                  Parent Email (Read-Only Login, optional)
                </label>
                <input
                  type="email"
                  value={userParentEmail}
                  onChange={e => setUserParentEmail(e.target.value)}
                  placeholder="parent@gmail.com"
                  className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={savingUser}
              className="w-full bg-[#0B1437] text-white font-bold rounded-full py-2.5 text-sm hover:bg-[#111f54] cursor-pointer"
            >
              {savingUser ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-rose-700">Delete {deleteTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              {deleteTarget?.type === 'route'
                ? 'This will permanently delete this route and all of its stops. This action cannot be undone.'
                : 'This action cannot be undone.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="rounded-full bg-rose-600 text-white hover:bg-rose-700"
            >
              Confirm Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Edit Confirmation AlertDialog */}
      <AlertDialog open={!!confirmEditAction} onOpenChange={(o) => { if (!o) setConfirmEditAction(null); }}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900">{confirmEditAction?.title}</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              {confirmEditAction?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const fn = confirmEditAction?.onConfirm;
                setConfirmEditAction(null);
                if (fn) await fn();
              }}
              className="rounded-full bg-[#0B1437] text-white hover:bg-[#111f54]"
            >
              Confirm Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Live Bus Tracking Modal */}
      {(() => {
        const trackingBus = trackingBusId !== null ? buses.find((b: any) => b.id === trackingBusId) : null;
        const trackingStops = trackingBus?.route_id
          ? stops.filter((s: any) => s.route_id === trackingBus.route_id)
          : [];
        return (
          <Dialog open={trackingBusId !== null} onOpenChange={(o) => { if (!o) setTrackingBusId(null); }}>
            <DialogContent className="rounded-3xl bg-white border-slate-200 sm:max-w-3xl">
              <DialogHeader>
                <div className="flex items-center justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle className="text-slate-900 flex items-center gap-2">
                      <Bus className="w-5 h-5 text-[#0B1437]" />
                      {trackingBus ? `${trackingBus.number} · Live Tracking` : 'Live Tracking'}
                    </DialogTitle>
                    <DialogDescription className="text-slate-500 mt-0.5">
                      {trackingBus
                        ? `${trackingBus.route_name || 'Unassigned Route'} · Driver: ${trackingBus.driver_name || 'N/A'}`
                        : 'Live bus telemetry'}
                    </DialogDescription>
                  </div>
                  {trackingBus && <StatusBadge status={trackingBus.tracking_status || 'connected'} />}
                </div>
              </DialogHeader>
              {trackingBus && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Speed</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{trackingBus.current_speed ?? 0} km/h</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Battery</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{trackingBus.battery_level ?? 100}%</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Last Update</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{timeAgo(trackingBus.last_seen)}</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Coordinates</div>
                      <div className="text-xs font-bold text-slate-900 mt-1 truncate">
                        {trackingBus.current_lat != null && trackingBus.current_lng != null
                          ? `${Number(trackingBus.current_lat).toFixed(4)}, ${Number(trackingBus.current_lng).toFixed(4)}`
                          : 'Waiting for GPS'}
                      </div>
                    </div>
                  </div>
                  <BusMap
                    key={trackingBus.id}
                    buses={[{
                      id: trackingBus.id,
                      bus_number: trackingBus.number,
                      route_name: trackingBus.route_name || 'Route',
                      route_color: trackingBus.route_color || '#f59e0b',
                      current_lat: trackingBus.current_lat,
                      current_lng: trackingBus.current_lng,
                      current_speed: trackingBus.current_speed ?? 0,
                      tracking_status: trackingBus.tracking_status || 'connected',
                      driver_name: trackingBus.driver_name || 'N/A',
                      battery_level: trackingBus.battery_level,
                      last_seen: trackingBus.last_seen,
                    }]}
                    stops={trackingStops}
                    focusBusId={trackingBus.id}
                    height="h-[380px]"
                  />
                </div>
              )}
            </DialogContent>
          </Dialog>
        );
      })()}
    </AppShell>
  );
}
