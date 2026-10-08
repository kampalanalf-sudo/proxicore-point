import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import * as L from 'leaflet';
import { Crosshair, LocateFixed, Radar, ShieldAlert } from 'lucide-react';
import { registryList } from '../lib/auth';
import { hash, type Dataset } from '../lib/data';
import { trackDevices, type TrackedDevice } from '../lib/identity';
import type { Environment } from '../lib/ranging';

import type { RegistryUser } from '../lib/auth';

interface Props {
  liveDatasets: Dataset[];
  environment: Environment;
  currentUsername: string;
  cloudUsers?: RegistryUser[];
}

interface MapPoint {
  key: string;
  name: string;
  operator: string;
  lat: number;
  lon: number;
  estimated: boolean;
  distance: number | null;
  rssi: number | null;
  bearing: number | null;
  confidence: TrackedDevice['identityConfidence'];
  appearances: number;
  aliases: string[];
}

function destinationPoint(lat: number, lon: number, distanceM: number, bearingDeg: number) {
  const R = 6371000;
  const d = distanceM / R;
  const br = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br));
  const lon2 = lon1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: (lat2 * 180) / Math.PI, lon: (lon2 * 180) / Math.PI };
}

function layoutBearing(device: TrackedDevice): number {
  if (device.estimatedBearing !== null) return device.estimatedBearing;
  if (device.latest.bearing !== null) return device.latest.bearing;
  return parseInt(hash(device.name).slice(0, 4), 16) % 360;
}

export function PointMapView({ liveDatasets, environment, currentUsername, cloudUsers = [] }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [adminPos, setAdminPos] = useState<{ lat: number; lon: number; accuracy: number | null } | null>(null);
  const [geoError, setGeoError] = useState('');
  const [geoState, setGeoState] = useState<'idle' | 'locating' | 'live' | 'denied'>('idle');
  const [operatorFilter, setOperatorFilter] = useState('all');
  const [showEstimated, setShowEstimated] = useState(true);

  // All scanning devices across every published workspace + current live session + cloud
  const combined = useMemo(() => {
    const registry = registryList();
    const seen = new Map<string, { displayName: string; username: string; recs: Dataset['records'] }>();
    for (const entry of Object.values(registry)) {
      const recs = entry.datasets.flatMap((d) => d.records);
      if (recs.length) seen.set(entry.id, { displayName: entry.displayName, username: entry.username, recs: recs.map((r) => ({ ...r })) });
    }
    for (const entry of cloudUsers) {
      const recs = entry.datasets.flatMap((d) => d.records);
      if (!recs.length) continue;
      const prev = seen.get(entry.id);
      // Cloud wins (fresher + cross-device); merge obs counts
      seen.set(entry.id, { displayName: entry.displayName, username: entry.username, recs: [...(prev?.recs ?? []), ...recs.map((r) => ({ ...r }))] });
    }
    const byOperator = [...seen.values()].map((v) => ({ operator: `${v.displayName} (@${v.username})`, records: v.recs }));
    // Include unsaved live datasets from this admin session too
    const liveRecs = liveDatasets.flatMap((d) => d.records);
    if (liveRecs.length && !byOperator.some((o) => o.operator.includes(currentUsername))) {
      byOperator.push({ operator: `This console (${currentUsername}) · unsaved live`, records: liveRecs.map((r) => ({ ...r })) });
    }
    return byOperator;
  }, [liveDatasets, currentUsername, cloudUsers]);

  const allRecords = useMemo(() => combined.flatMap((c) => c.records.map((r) => ({ record: r, op: c.operator }))), [combined]);
  const devices = useMemo(() => {
    if (!allRecords.length) return [] as Array<TrackedDevice & { operator: string }>;
    // Track globally so the same BLE identity seen by two operators merges
    const tracked = trackDevices(allRecords.map((a) => a.record), environment);
    // Attribute each identity to the operator(s) that saw it
    return tracked.map((t) => {
      const ops = new Set<string>();
      for (const rec of t.records) {
        const found = allRecords.find((a) => a.record.id === rec.id);
        if (found?.op) ops.add(found.op);
      }
      return { ...t, operator: [...ops].join(' · ') || 'unknown console' };
    });
  }, [allRecords, environment]);

  const operators = useMemo(() => [...new Set(devices.flatMap((d) => d.operator.split(' · ')))], [devices]);

  const points: MapPoint[] = useMemo(() => {
    if (!adminPos) return [];
    return devices
      .filter((d) => (operatorFilter === 'all' ? true : d.operator.includes(operatorFilter)))
      .flatMap((d): MapPoint[] => {
        // Prefer a real recorded fix
        const fixed = d.records.find((r) => r.lat !== null && r.lon !== null);
        if (fixed && fixed.lat !== null && fixed.lon !== null) {
          return [{ key: d.identityKey, name: d.name, operator: d.operator, lat: fixed.lat, lon: fixed.lon, estimated: false, distance: d.estimatedDistance, rssi: d.averageRssi, bearing: d.estimatedBearing ?? d.latest.bearing, confidence: d.identityConfidence, appearances: d.appearances, aliases: d.aliases }];
        }
        if (d.estimatedDistance === null) return [];
        if (!showEstimated) return [];
        const dest = destinationPoint(adminPos.lat, adminPos.lon, Math.min(d.estimatedDistance, 250), layoutBearing(d));
        return [{ key: d.identityKey, name: d.name, operator: d.operator, lat: dest.lat, lon: dest.lon, estimated: true, distance: d.estimatedDistance, rssi: d.averageRssi, bearing: d.estimatedBearing ?? d.latest.bearing, confidence: d.identityConfidence, appearances: d.appearances, aliases: d.aliases }];
      });
  }, [devices, adminPos, operatorFilter, showEstimated]);

  function locate() {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not available in this browser.');
      setGeoState('denied');
      return;
    }
    setGeoState('locating');
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAdminPos({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setGeoState('live');
      },
      (err) => {
        setGeoState('denied');
        setGeoError(err.code === err.PERMISSION_DENIED ? 'Location permission was denied. Enable it in the browser site settings, then try again.' : 'Could not read your location. Check GPS / network location and retry.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    );
  }

  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setAdminPos({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setGeoState((s) => (s === 'idle' ? 'live' : s));
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  // Init map once
  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;
    const map = L.map(mapRef.current, { zoomControl: true, attributionControl: true }).setView([0.4014, 32.6206], 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    leafletMap.current = map;
    // Fix sizing inside flex layout
    setTimeout(() => map.invalidateSize(), 300);
    return () => {
      map.remove();
      leafletMap.current = null;
    };
  }, []);

  // Render markers
  useEffect(() => {
    const map = leafletMap.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: L.LatLngExpression[] = [];
    if (adminPos) {
      const adminIcon = L.divIcon({
        className: 'point-admin-marker',
        html: `<div class="point-admin-dot"><span>YOU</span></div>`,
        iconSize: [46, 46],
        iconAnchor: [23, 23],
      });
      L.marker([adminPos.lat, adminPos.lon], { icon: adminIcon, title: 'Admin — this console' })
        .bindPopup(`<strong>Admin — this console</strong><br/>${adminPos.lat.toFixed(6)}, ${adminPos.lon.toFixed(6)}${adminPos.accuracy ? `<br/>±${Math.round(adminPos.accuracy)} m` : ''}`)
        .addTo(layer);
      if (adminPos.accuracy && adminPos.accuracy < 500) {
        L.circle([adminPos.lat, adminPos.lon], { radius: adminPos.accuracy, color: '#79e3c8', weight: 1, opacity: 0.5, fillOpacity: 0.06 }).addTo(layer);
      }
      bounds.push([adminPos.lat, adminPos.lon]);
    }
    for (const p of points) {
      const color = p.confidence === 'high' ? '#79e3c8' : p.confidence === 'medium' ? '#7da9e4' : '#dbb37c';
      const icon = L.divIcon({
        className: 'point-device-marker',
        html: `<div class="point-device-dot" style="--dot:${color};${p.estimated ? 'opacity:.85;' : ''}"><i></i></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const label = `${p.estimated ? 'Estimated position' : 'Recorded fix'} · ${p.distance !== null ? `${p.distance < 1 ? Math.round(p.distance * 100) + ' cm' : p.distance.toFixed(1) + ' m'}` : 'unknown range'}${p.rssi !== null ? ` · ${Math.round(p.rssi)} dBm` : ''}`;
      L.marker([p.lat, p.lon], { icon, title: `${p.name} — ${label}` })
        .bindPopup(
          `<strong>${p.name}</strong><br/>${label}<br/><span style="opacity:.75">${p.operator}</span>${p.aliases.length > 1 ? `<br/><span style="opacity:.75">Aliases: ${p.aliases.join(', ')}</span>` : ''}<br/><span style="opacity:.75">Seen ${p.appearances}× · ${p.confidence} confidence</span>${p.estimated ? `<br/><em>Projected from admin position using RSSI path-loss. Not a GPS fix.</em>` : ''}`,
        )
        .addTo(layer);
      bounds.push([p.lat, p.lon]);
    }
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds).pad(0.25), { animate: true });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], Math.max(map.getZoom(), 16), { animate: true });
    }
  }, [points, adminPos]);

  return (
    <div className="point-page">
      <div className="point-toolbar panel">
        <div className="point-locate">
          <button className="button button-primary" onClick={locate} disabled={geoState === 'locating'}>
            <LocateFixed size={16} />{geoState === 'locating' ? 'Locating…' : adminPos ? 'Re-center on me' : 'Show my location'}
          </button>
          <div className="point-admin-readout">
            {adminPos ? (
              <>
                <strong className="mono">{adminPos.lat.toFixed(6)}, {adminPos.lon.toFixed(6)}</strong>
                <span>{adminPos.accuracy ? `±${Math.round(adminPos.accuracy)} m` : ''} · live GPS</span>
              </>
            ) : (
              <span className="muted">Admin GPS not locked yet — estimated overlays need it.</span>
            )}
          </div>
        </div>
        <div className="point-filters">
          <label>Operator<select aria-label="Filter by operator" value={operatorFilter} onChange={(e) => setOperatorFilter(e.target.value)}><option value="all">All consoles ({devices.length})</option>{operators.map((op) => <option key={op} value={op}>{op}</option>)}</select></label>
          <label className="checkbox-label"><input type="checkbox" checked={showEstimated} onChange={(e) => setShowEstimated(e.target.checked)} />Show RSSI-projected positions</label>
        </div>
      </div>

      {geoError && <div className="inline-error" role="alert">{geoError}</div>}

      <div className="point-layout">
        <section className="panel point-map-panel">
          <div className="panel-heading">
            <div><h2>P.O.I.N.T. — live operational map</h2><p>Combined identities from every scanning console, around the admin</p></div>
            <span className="quiet-label">{points.length} PLOTTED · {devices.length} IDENTITIES</span>
          </div>
          <div ref={mapRef} className="point-leaflet" aria-label="Combined device map around admin location" />
          <div className="point-legend">
            <span><i className="legend-admin" />Admin (you)</span>
            <span><i className="legend-high" />High-confidence identity</span>
            <span><i className="legend-med" />Medium</span>
            <span><i className="legend-low" />Low / rotating label</span>
          </div>
        </section>

        <aside className="panel point-side">
          <div className="panel-heading"><div><h2>On this map</h2><p>Tap a row to fly to it</p></div><Radar size={16} className="muted" /></div>
          <div className="point-list">
            {!adminPos && <div className="empty-state compact"><Crosshair size={24} /><h3>Waiting for admin GPS</h3><p>Press “Show my location” so relative overlays can be drawn.</p></div>}
            {adminPos && !points.length && <div className="empty-state compact"><Crosshair size={24} /><h3>No plottable signals</h3><p>Run a scan or import a session with coordinates or RSSI.</p></div>}
            {points.slice(0, 60).map((p) => (
              <button
                key={p.key}
                className="point-row"
                onClick={() => {
                  const map = leafletMap.current;
                  if (map) map.flyTo([p.lat, p.lon], 17, { duration: 0.8 });
                }}
              >
                <span className="point-row-dot" style={{ background: p.confidence === 'high' ? '#79e3c8' : p.confidence === 'medium' ? '#7da9e4' : '#dbb37c' }} />
                <span className="point-row-main"><strong>{p.name}</strong><small>{p.operator}</small></span>
                <span className="point-row-meta mono">{p.distance !== null ? (p.distance < 1 ? `${Math.round(p.distance * 100)}cm` : `${p.distance.toFixed(1)}m`) : '--'}{p.estimated ? ' est' : ''}</span>
              </button>
            ))}
          </div>
          <div className="point-caveat"><ShieldAlert size={15} /><p>Estimated rings are RSSI path-loss projections from <em>your</em> position — not device GPS. Broadcast names are not proof of a person. Treat P.O.I.N.T. as an investigative overlay, not tracking evidence.</p></div>
        </aside>
      </div>
    </div>
  );
}
