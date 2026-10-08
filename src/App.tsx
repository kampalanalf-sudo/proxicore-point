import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, Bluetooth, BookOpen, Braces, CalendarDays,
  ChartNoAxesCombined, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  ChevronsUpDown, CircleHelp, Copy, Crosshair, Database, Download, FileJson,
  FileSpreadsheet, FileText, FolderOpen, Fingerprint, Info, Layers3, LayoutDashboard, LockKeyhole,
  LogOut, Map as MapIcon, Maximize2, Menu, PanelLeft, Plus, Radio, RotateCcw, Search,
  Settings2, Shield, ShieldCheck, Signal, Smartphone, Trash2, Volume2, VolumeX, X,
} from 'lucide-react';
import { DeviceTable } from './components/DeviceTable';
import { DeviceDrawer, copyText } from './components/DeviceDrawer';
import { ImportDialog } from './components/ImportDialog';
import { Modal } from './components/Modal';
import { AdminDashboard } from './components/AdminDashboard';
import { AiPanel } from './components/AiPanel';
import { LoginScreen } from './components/LoginScreen';
import { PointMapView } from './components/PointMapView';
import { Manuals } from './components/Manuals';
import { NativeBuilds } from './components/NativeBuilds';
import { DistributionChart, Radar, SignalScatter, matchesBand, type SignalBand } from './components/Visualizations';
import {
  createScanSession, dateRange, deduplicate, downloadFile, formatDate, formatDistance, strength,
  toCsv, type Dataset, type Device, type Observation,
} from './lib/data';
import { currentUser, logout, publishRegistry, settingsKey, workspaceKey, type RegistryUser, type User } from './lib/auth';
import { identitySummary, trackDevices } from './lib/identity';
import { RadarAudio } from './lib/audio';
import type { Environment } from './lib/ranging';
import { readScannerLocation, startBluetoothScan } from './lib/bluetooth';
import { CloudSettings } from './components/CloudSettings';
import { deleteSessionFromCloud, fetchAllWorkspacesFromCloud, isCloudConfigured, pushWorkspaceToCloud, subscribeToCloud } from './lib/supabase';
import { getPlatform } from './lib/native';

type Page = 'overview' | 'devices' | 'sessions' | 'signals' | 'raw' | 'admin' | 'identities' | 'point' | 'manuals' | 'native';
type Dialog = 'import' | 'export' | 'help' | 'settings' | 'radar' | 'delete' | null;
const PAGE_CONTENT: Record<Page, { title: string; subtitle: string; label: string }> = {
  overview: { title: 'Proximity overview', subtitle: 'A clearer picture of the signals around you.', label: 'Overview' },
  devices: { title: 'Device explorer', subtitle: 'Every broadcast, with the details that matter.', label: 'Devices' },
  sessions: { title: 'Recording sessions', subtitle: 'Your field observations, organized in one private workspace.', label: 'Sessions' },
  signals: { title: 'Signal analysis', subtitle: 'Look closer at signal strength, proximity, and the patterns between them.', label: 'Signal analysis' },
  raw: { title: 'Raw observations', subtitle: 'The measurements behind the picture. Nothing hidden, nothing inferred.', label: 'Raw data' },
  admin: { title: 'Admin operations', subtitle: 'Every published scan on this device, by operator.', label: 'Admin' },
  identities: { title: 'Identity ledger', subtitle: 'Repeated BLE identities, aliases merged, rotating labels kept apart.', label: 'Identities' },
  point: { title: 'P.O.I.N.T. — live operational map', subtitle: 'All scanning consoles juxtaposed around the admin’s live position.', label: 'P.O.I.N.T.' },
  manuals: { title: 'Field manuals', subtitle: 'Operator and admin guides for ProxiCore POINT.', label: 'Manuals' },
  native: { title: 'Native apps — APK + EXE', subtitle: 'Full-sensor Android and Windows builds with richer BLE data.', label: 'APK / EXE' },
};
export const PRODUCT_NAME = 'ProxiCore POINT';
export const PRODUCT_TAGLINE = 'Person Of Interest Tracking Tool';

interface Settings {
  persist: boolean;
  animate: boolean;
  audio: boolean;
  groqKey: string;
  environment: Environment;
}

function loadWorkspace(userId: string): { datasets: Dataset[]; activeId: string } {
  const live = createScanSession();
  try {
    const saved = JSON.parse(localStorage.getItem(workspaceKey(userId)) || 'null');
    if (saved?.datasets?.length && saved.datasets.every((d: Dataset) => typeof d.name === 'string' && Array.isArray(d.records) && d.records.every((r: Observation) => typeof r.name === 'string' && typeof r.id === 'string'))) {
      const datasets = (saved.datasets as Dataset[]).filter((d) => !String(d.id).startsWith('reference-'));
      if (datasets.length) {
        const activeId = datasets.some((d) => d.id === saved.activeId) ? saved.activeId : datasets[0].id;
        return { datasets, activeId };
      }
    }
  } catch { /* A blocked storage area should not prevent local analysis. */ }
  return { datasets: [live], activeId: live.id };
}

function loadSettings(userId: string): Settings {
  try { return { persist: true, animate: true, audio: false, groqKey: '', environment: 'indoor', ...JSON.parse(localStorage.getItem(settingsKey(userId)) || '{}') }; }
  catch { return { persist: true, animate: true, audio: false, groqKey: '', environment: 'indoor' }; }
}

function BrandMark({ small = false }: { small?: boolean }) {
  return <svg width={small ? 25 : 33} height={small ? 25 : 33} viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="14" stroke="currentColor" strokeWidth="1.7" strokeDasharray="69 19" transform="rotate(-82 18 18)" /><circle cx="18" cy="18" r="9" stroke="currentColor" strokeWidth="1.7" strokeDasharray="40 17" transform="rotate(-92 18 18)" /><circle cx="18" cy="18" r="3.2" fill="currentColor" /><path d="M20.5 15.5L30.5 5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="30.7" cy="5.3" r="2" fill="currentColor" /></svg>;
}

function Metric({ label, value, unit, description, icon, accent = false }: { label: string; value: string | number; unit?: string; description: ReactNode; icon: ReactNode; accent?: boolean }) {
  return <div className="metric"><div className="metric-label"><span>{label}</span>{icon}</div><div className={`metric-value ${accent ? 'text-accent' : ''}`}>{value}<span>{unit}</span></div><div className="metric-description">{description}</div></div>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? 'checked' : ''}`} onClick={() => onChange(!checked)}><span /></button>;
}

function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [initial] = useState(() => loadWorkspace(user.id));
  const [datasets, setDatasets] = useState<Dataset[]>(initial.datasets);
  const [activeId, setActiveId] = useState(initial.activeId);
  const [viewing, setViewing] = useState<RegistryUser | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [dateFilter, setDateFilter] = useState('all');
  const [band, setBand] = useState<SignalBand | null>(null);
  const [range, setRange] = useState(60);
  const [chartMode, setChartMode] = useState<'rssi' | 'distance'>('rssi');
  const [inspectedName, setInspectedName] = useState<string | null>(null);
  const [focusedName, setFocusedName] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const scanStop = useRef<(() => void) | null>(null);
  const scanGeneration = useRef(0);
  const [settings, setSettings] = useState(() => loadSettings(user.id));
  const audio = useRef(new RadarAudio());
  const readOnly = viewing !== null && viewing.id !== user.id;
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exportKind, setExportKind] = useState<'html' | 'csv' | 'json'>('html');
  const [deleteTarget, setDeleteTarget] = useState<Dataset | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [rawView, setRawView] = useState<'table' | 'json'>('table');
  const [rawQuery, setRawQuery] = useState('');
  const [rawPage, setRawPage] = useState(1);
  const [sessionQuery, setSessionQuery] = useState('');
  const [cloudUsers, setCloudUsers] = useState<RegistryUser[]>([]);
  const [cloudError, setCloudError] = useState('');
  const [cloudSync, setCloudSync] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const reducedMotion = useReducedMotion();

  const active = datasets.find((d) => d.id === activeId) || datasets[0] || createScanSession();
  const records = useMemo(() => dateFilter === 'all' ? active.records : active.records.filter((r) => r.timestamp?.startsWith(dateFilter)), [active.records, dateFilter]);
  const devices = useMemo(() => trackDevices(records, settings.environment), [records, settings.environment]);
  const ledger = useMemo(() => identitySummary(devices), [devices]);
  const plottedDevices = useMemo(() => band ? devices.filter((d) => matchesBand(d.latest, band)) : devices, [devices, band]);
  const inspected = devices.find((d) => d.identityKey === inspectedName || d.name === inspectedName);
  const dates = useMemo(() => [...new Set(active.records.flatMap((r) => r.timestamp ? [r.timestamp.slice(0, 10)] : []))].sort(), [active.records]);
  const metrics = useMemo(() => {
    const signals = records.filter((r) => r.rssi !== null);
    const distances = records.filter((r) => r.distance !== null).sort((a, b) => a.distance! - b.distance!);
    return {
      average: signals.length ? signals.reduce((sum, r) => sum + r.rssi!, 0) / signals.length : null,
      closest: distances[0],
      strong: signals.filter((r) => strength(r.rssi) === 'Strong').length,
      weak: signals.filter((r) => strength(r.rssi) === 'Weak').length,
      signalCount: signals.length,
      locations: new Set(records.filter((r) => r.lat !== null && r.lon !== null).map((r) => `${r.lat},${r.lon}`)).size,
      days: new Set(records.filter((r) => r.timestamp).map((r) => r.timestamp!.slice(0, 10))).size,
    };
  }, [records]);
  const rawRecords = useMemo(() => rawQuery.trim() ? records.filter((r) => JSON.stringify(r).toLowerCase().includes(rawQuery.toLowerCase())) : records, [records, rawQuery]);
  const rawPages = Math.max(1, Math.ceil(rawRecords.length / 12));

  function notify(message: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }

  useEffect(() => {
    try {
      localStorage.setItem(settingsKey(user.id), JSON.stringify(settings));
      if (settings.persist && !readOnly) localStorage.setItem(workspaceKey(user.id), JSON.stringify({ datasets, activeId }));
      if (!readOnly) publishRegistry(user, datasets, activeId);
    } catch { notify('Browser storage is unavailable. This session works, but will not be saved.'); }
  }, [datasets, activeId, settings, user, readOnly]);

  // Push this console's scans to Supabase (debounced) + pull everyone's scans
  useEffect(() => {
    if (readOnly || !isCloudConfigured()) return;
    setCloudSync('syncing');
    const t = setTimeout(() => {
      pushWorkspaceToCloud(user, datasets, activeId)
        .then(() => setCloudSync('ok'))
        .catch((e) => {
          setCloudSync('error');
          setCloudError(e instanceof Error ? e.message : 'Cloud sync failed.');
        });
    }, 1500);
    return () => clearTimeout(t);
  }, [datasets, activeId, user, readOnly]);

  useEffect(() => {
    if (!isCloudConfigured()) { setCloudUsers([]); return; }
    let cancelled = false;
    const pull = () => {
      fetchAllWorkspacesFromCloud()
        .then((list) => { if (!cancelled) { setCloudUsers(list); setCloudError(''); } })
        .catch((e) => { if (!cancelled) setCloudError(e instanceof Error ? e.message : 'Could not load cloud scans.'); });
    };
    pull();
    const unsub = subscribeToCloud(pull);
    const timer = setInterval(pull, 15000);
    return () => { cancelled = true; clearInterval(timer); unsub(); };
  }, [page]);
  useEffect(() => {
    if (!settings.audio) { audio.current.stop(); return; }
    const timer = window.setInterval(() => {
      audio.current.sweep();
      const closest = devices.reduce((min, d) => d.estimatedDistance !== null && d.estimatedDistance < min ? d.estimatedDistance : min, 999);
      if (closest < 900) audio.current.proximity(closest);
    }, 900);
    return () => window.clearInterval(timer);
  }, [settings.audio, devices]);

  useEffect(() => { setRawPage(1); }, [rawQuery, dateFilter, activeId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement)?.tagName)) return;
      if (event.key === 'Escape') { setMobileNav(false); setDialog(null); setInspectedName(null); return; }
      if (dialog || inspectedName) return;
      if (event.key.toLowerCase() === 'i') setDialog('import');
      if (event.key === '?') setDialog('help');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, inspectedName]);
  useEffect(() => () => { scanStop.current?.(); if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  function navigate(next: Page) { setPage(next); setMobileNav(false); setInspectedName(null); window.scrollTo({ top: 0, behavior: 'instant' }); }
  function selectSession(id: string) { setActiveId(id); setDateFilter('all'); setBand(null); setInspectedName(null); setFocusedName(null); setRawQuery(''); }
  function inspect(device: Device) { setInspectedName('identityKey' in device ? (device as { identityKey: string }).identityKey : device.name); setFocusedName(device.name); setDialog(null); }
  function stopScan() {
    scanGeneration.current += 1;
    scanStop.current?.();
    scanStop.current = null;
    setScanning(false);
  }
  async function beginScan() {
    if (readOnly) return;
    stopScan();
    const generation = ++scanGeneration.current;
    try {
      const location = await readScannerLocation();
      if (generation !== scanGeneration.current) return;
      const live = createScanSession();
      setDatasets((current) => [live, ...current.filter((d) => d.records.length > 0)]);
      setActiveId(live.id);
      setDateFilter('all');
      const stop = await startBluetoothScan((record) => {
        if (generation !== scanGeneration.current) return;
        setDatasets((current) => current.map((dataset) => {
          if (dataset.id !== live.id) return dataset;
          const prior = dataset.records.filter((item) => item.id === record.id);
          const rest = dataset.records.filter((item) => item.id !== record.id);
          const lastRssi = prior[prior.length - 1]?.rssi;
          const smoothed = lastRssi !== null && lastRssi !== undefined && record.rssi !== null ? Math.round(lastRssi * 0.6 + record.rssi * 0.4) : record.rssi;
          return { ...dataset, records: [...rest, ...[...prior, { ...record, rssi: smoothed }].slice(-20)] };
        }));
      }, settings.environment, location);
      if (generation !== scanGeneration.current) { stop(); return; }
      scanStop.current = stop;
      setScanning(true);
      notify('Live scan started. Nearby BLE advertisements will appear as they are received.');
    } catch (error) {
      setScanning(false);
      notify(error instanceof Error ? error.message : 'The Bluetooth scan could not start.');
    }
  }
  function importRecords(name: string, imported: Observation[], warnings: string[], source: 'upload' | 'paste', append: boolean) {
    if (append) {
      const merged = deduplicate([...active.records, ...imported]);
      const duplicateCount = active.records.length + imported.length - merged.length;
      setDatasets((old) => old.map((d) => d.id === active.id ? { ...d, records: merged, warnings: [...new Set([...d.warnings, ...warnings])], source, importedAt: new Date().toISOString() } : d));
      setDateFilter('all'); setBand(null);
      notify(`${merged.length - active.records.length} observations added${duplicateCount ? `; ${duplicateCount} duplicates skipped` : ''}.`);
    } else {
      const id = `import-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setDatasets((old) => [...old, { id, name, records: imported, warnings, source, importedAt: new Date().toISOString() }]);
      selectSession(id); notify(`${imported.length} observations imported. Ready to explore.`);
    }
    setDialog(null); setPage('overview');
  }
  function exportCsv(selected: Observation[]) { downloadFile('point-observations.csv', toCsv(selected), 'text/csv;charset=utf-8'); notify(`${selected.length} observations exported as CSV.`); }

  function exportReport() {
    const baseName = active.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9 ()_-]/gi, '') || 'point';
    if (exportKind === 'csv') downloadFile(`${baseName}-observations.csv`, toCsv(records), 'text/csv;charset=utf-8');
    if (exportKind === 'json') downloadFile(`${baseName}-analysis.json`, JSON.stringify({ name: active.name, exportedAt: new Date().toISOString(), summary: { observations: records.length, devices: devices.length, averageRssi: metrics.average, closestDistance: metrics.closest?.distance ?? null, dateRange: dateRange(records) }, warnings: active.warnings, records }, null, 2), 'application/json');
    if (exportKind === 'html') {
      const escape = (value: unknown) => String(value ?? 'Not recorded').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
      const rows = records.map((r) => `<tr><td>${escape(r.name)}</td><td>${escape(r.distance)}</td><td>${escape(r.rssi)}</td><td>${escape(r.bearing)}</td><td>${escape(r.timestamp)}</td><td>${escape(r.lat)}</td><td>${escape(r.lon)}</td></tr>`).join('');
      const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ProxiCore POINT | ${escape(active.name)}</title><style>body{max-width:1100px;margin:50px auto;padding:0 25px;color:#19332d;font:14px/1.7 system-ui}h1{font-size:36px;letter-spacing:-1px}header{border-bottom:2px solid #39836f;padding-bottom:20px}.brand{font-size:13px;letter-spacing:3px;color:#39836f}.summary{display:flex;flex-wrap:wrap;gap:40px;padding:30px 0}.summary strong{font-size:28px;display:block}table{width:100%;border-collapse:collapse;font-size:11px}th,td{text-align:left;padding:10px 7px;border-bottom:1px solid #dce5e1;overflow-wrap:anywhere}th{background:#eff6f2}aside{padding:18px;background:#eff6f2;margin:24px 0;color:#41574e}@media print{body{margin:15px}tr{break-inside:avoid}}</style><header><div class="brand">PROXICORE POINT / PERSON OF INTEREST TRACKING TOOL</div><h1>Proximity analysis report</h1><p>${escape(active.name)} | ${escape(dateRange(records))}</p></header><div class="summary"><div><strong>${devices.length}</strong>Unique broadcast names</div><div><strong>${records.length}</strong>Observations</div><div><strong>${metrics.average?.toFixed(1) ?? '--'} dBm</strong>Average RSSI</div><div><strong>${formatDistance(metrics.closest?.distance ?? null)}</strong>Closest reported signal</div></div><aside><strong>Interpretation & limitations</strong><br>Distance and bearing are unverified reported estimates. Capture coordinates belong to the scanner, not to detected devices. Broadcast names can change or be reused. A Person- label does not establish a human identity or presence. Manufacturer IDs do not prove a device model or ownership. ${active.source === 'scan' ? 'This report includes live BLE advertisements captured in the browser.' : ''}</aside><h2>Observations</h2><table><thead><tr><th>Name</th><th>Distance (m)</th><th>RSSI (dBm)</th><th>Bearing</th><th>Timestamp (UTC)</th><th>Latitude</th><th>Longitude</th></tr></thead><tbody>${rows}</tbody></table><p>Generated locally with ProxiCore POINT. ${escape(new Date().toISOString())}</p></html>`;
      downloadFile(`${baseName}-report.html`, html, 'text/html');
    }
    setDialog(null); notify('Your export is ready. Download started.');
  }

  function resetWorkspace() {
    const live = createScanSession();
    setDatasets([live]); selectSession(live.id); setPage('overview');
    setResetConfirm(false); setDialog(null); notify('Workspace cleared. Press SCAN to listen for nearby devices.');
  }

  const metricRow = <div className="metrics-row">
    <Metric label="Unique devices" value={devices.length} description="Distinct broadcast names" icon={<Bluetooth size={17} />} />
    <Metric label="Observations" value={records.length} description={metrics.days ? <>Across {metrics.days} recording {metrics.days === 1 ? 'day' : 'days'}</> : 'Undated device captures'} icon={<Layers3 size={17} />} />
    <Metric label="Closest signal" value={metrics.closest?.distance?.toFixed(2) ?? '--'} unit="m" description={<span className="mono">{metrics.closest?.name || 'No distance recorded'}</span>} icon={<Crosshair size={17} />} accent />
    <Metric label="Average RSSI" value={metrics.average === null ? '--' : metrics.average.toFixed(1)} unit="dBm" description={<><span className={`small-dot ${metrics.average !== null && metrics.average < -85 ? 'amber' : 'mint'}`} />{metrics.average === null ? 'No signal measurements' : metrics.average < -85 ? 'Mostly weak signals' : metrics.average < -65 ? 'Moderate signal strength' : 'Mostly strong signals'}</>} icon={<Signal size={17} />} />
  </div>;

  const distributionPanel = <section className="panel distribution-panel">
    <div className="panel-heading"><div><h2>Signal distribution</h2><p>{chartMode === 'rssi' ? 'Strength across all observations' : 'Estimated proximity across observations'}</p></div><label className="small-select"><select aria-label="Distribution measurement" value={chartMode} onChange={(e) => { setChartMode(e.target.value as 'rssi' | 'distance'); setBand(null); }}><option value="rssi">RSSI</option><option value="distance">Distance</option></select><ChevronDown size={12} /></label></div>
    <DistributionChart records={records} mode={chartMode} selected={band} onSelect={setBand} />
    <div className="distribution-summary"><div><span className="small-dot mint" /><span>Strong signals</span><strong>{metrics.strong}<small> / {metrics.signalCount}</small></strong></div><div><span className="small-dot amber" /><span>Weak signals</span><strong>{metrics.weak}<small> / {metrics.signalCount}</small></strong></div></div>
    <div className="chart-hint"><Info size={12} /><span>Click a bar to filter the device explorer</span><ArrowRight size={12} /></div>
  </section>;

  return <div className="app-shell">
    <AnimatePresence>{mobileNav && <motion.div className="mobile-nav-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />}</AnimatePresence>
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <button className="brand" onClick={() => navigate('overview')} aria-label="ProxiCore POINT overview"><span className="brand-symbol"><BrandMark /></span><span className="brand-text">proxicore&nbsp;POINT<span>PERSON OF INTEREST TRACKING TOOL</span></span></button>
      <div className="nav-section-label">WORKSPACE</div>
      <nav aria-label="Workspace navigation">
        <button className={`nav-item ${page === 'overview' ? 'active' : ''}`} onClick={() => navigate('overview')}><LayoutDashboard size={18} /><span>Overview</span></button>
        <button className={`nav-item ${page === 'devices' ? 'active' : ''}`} onClick={() => navigate('devices')}><Bluetooth size={18} /><span>Devices</span><span className="nav-count">{devices.length}</span></button>
        <button className={`nav-item ${page === 'sessions' ? 'active' : ''}`} onClick={() => navigate('sessions')}><FolderOpen size={18} /><span>Sessions</span><span className="nav-count subtle">{String(datasets.length).padStart(2, '0')}</span></button>
      </nav>
      <div className="nav-section-label second">ANALYZE</div>
      <nav aria-label="Analysis navigation"><button className={`nav-item ${page === 'signals' ? 'active' : ''}`} onClick={() => navigate('signals')}><ChartNoAxesCombined size={18} /><span>Signal analysis</span></button><button className={`nav-item ${page === 'identities' ? 'active' : ''}`} onClick={() => navigate('identities')}><Fingerprint size={18} /><span>Identities</span><span className="nav-count">{ledger.unique}</span></button><button className={`nav-item ${page === 'raw' ? 'active' : ''}`} onClick={() => navigate('raw')}><Braces size={18} /><span>Raw data</span></button>{user.role === 'admin' && <button className={`nav-item ${page === 'point' ? 'active' : ''}`} onClick={() => navigate('point')}><MapIcon size={18} /><span>P.O.I.N.T.</span></button>}{user.role === 'admin' && <button className={`nav-item ${page === 'admin' ? 'active' : ''}`} onClick={() => navigate('admin')}><Shield size={18} /><span>Admin</span></button>}</nav>
      <div className="nav-section-label second">GUIDES</div>
      <nav aria-label="Manuals navigation"><button className={`nav-item ${page === 'manuals' ? 'active' : ''}`} onClick={() => navigate('manuals')}><BookOpen size={18} /><span>Manuals</span></button><button className={`nav-item ${page === 'native' ? 'active' : ''}`} onClick={() => navigate('native')}><Smartphone size={18} /><span>APK / EXE</span></button></nav>
      <div className="sidebar-spacer" />
      <div className="sidebar-status"><div className="local-status-label"><span className="status-light" />LOCAL WORKSPACE</div><p>Your signals.<br />Your device. Your data.</p><span><LockKeyhole size={11} />Private by design</span></div>
      <div className="sidebar-bottom-nav"><button className="nav-item" onClick={() => { setDialog('help'); setMobileNav(false); }}><CircleHelp size={18} /><span>How it works</span><kbd>?</kbd></button><button className="nav-item" onClick={() => { setDialog('settings'); setMobileNav(false); }}><Settings2 size={18} /><span>Settings</span></button></div>
      <button className="workspace-button" onClick={() => setDialog('settings')}><span className="workspace-avatar"><BrandMark small /></span><span><strong>{user.displayName}</strong><small>{user.role} · @{user.username}</small></span><ChevronsUpDown size={14} /></button>
      <button className="nav-item" onClick={onLogout}><LogOut size={18} /><span>Sign out</span></button>
    </aside>

    <div className="workspace-main">
      <header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu-toggle" aria-label="Open navigation" onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button><PanelLeft size={17} className="desktop-panel-icon" /><span>Workspace</span><ChevronRight size={12} /><strong>{PAGE_CONTENT[page].label}</strong></div><div className="topbar-actions"><span className={`platform-pill platform-${getPlatform()}`} title="Scan engine in use">{getPlatform() === 'web' ? 'WEB' : getPlatform() === 'android' ? 'APK · NATIVE' : 'EXE · NATIVE'}</span>{cloudSync === 'syncing' ? <span className="private-indicator">Cloud sync…</span> : cloudSync === 'error' ? <span className="private-indicator" style={{ color: '#e89a9a' }}>Cloud error</span> : cloudUsers.length ? <span className="private-indicator">Cloud · {cloudUsers.length} ops</span> : null}{readOnly && <span className="private-indicator">Viewing {viewing?.displayName}</span>}<button className="icon-button" aria-label={settings.audio ? 'Mute radar audio' : 'Enable radar audio'} onClick={() => { if (!settings.audio) void audio.current.start().then(() => setSettings((s) => ({ ...s, audio: true }))).catch((e) => notify(e instanceof Error ? e.message : 'Audio unavailable.')); else { audio.current.stop(); setSettings((s) => ({ ...s, audio: false })); } }}>{settings.audio ? <Volume2 size={18} /> : <VolumeX size={18} />}</button><span className="private-indicator"><ShieldCheck size={14} />{user.role === 'admin' ? 'Admin' : 'Analyst'}</span><span className="topbar-divider" /><button className="icon-button" aria-label="Help and documentation" title="How it works (?)" onClick={() => setDialog('help')}><CircleHelp size={18} /></button><button className="profile-button" aria-label="Open workspace settings" onClick={() => setDialog('settings')}>{user.displayName.slice(0, 2).toUpperCase()}</button></div></header>

      <main className="main-content">
        <motion.div key={page} initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }}>
          <div className="page-heading"><div><div className="page-eyebrow">PROXICORE POINT · PERSON OF INTEREST TRACKING TOOL</div><h1>{PAGE_CONTENT[page].title}</h1><p>{PAGE_CONTENT[page].subtitle}</p></div><div className="page-actions"><button className="button export-button" aria-label="Export report" onClick={() => setDialog('export')}><ArrowDownToLine size={16} /><span>Export report</span></button><button className="button" onClick={() => setDialog('import')}><Plus size={17} />Import</button><button className="button button-primary" disabled={scanning || readOnly} onClick={() => void beginScan()}><Radio size={16} />{scanning ? 'Scanning...' : 'Scan'}</button></div></div>

          {page !== 'sessions' && page !== 'point' && page !== 'manuals' && page !== 'admin' && page !== 'native' && <div className="session-context"><div className="session-file"><FileSpreadsheet size={14} /><select aria-label="Active recording session" value={active.id} onChange={(e) => selectSession(e.target.value)}>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><ChevronDown size={12} /></div><span className="context-divider" /><label className="date-filter"><CalendarDays size={13} /><select aria-label="Filter by recording date" value={dateFilter} onChange={(e) => { setDateFilter(e.target.value); setBand(null); setInspectedName(null); }}><option value="all">{dateRange(active.records)}</option>{dates.length > 1 && dates.map((date) => <option key={date} value={date}>{formatDate(date)}</option>)}</select>{dates.length > 1 && <ChevronDown size={11} />}</label><span className="session-source"><span className="small-dot mint" />{active.source === 'scan' ? (scanning ? 'Live Bluetooth scan' : 'Scan snapshot') : 'Imported dataset'}<button className="icon-button" aria-label="About this dataset" title={active.warnings.join(' ') || 'Imported locally. Original source measurements are preserved.'} onClick={() => notify(active.warnings.join(' ') || `${active.name}: ${active.records.length} locally imported observations.`)}><Info size={12} /></button></span></div>}

          {page === 'overview' && <>
            {metricRow}
            <div className="overview-charts"><section className="panel radar-panel"><div className="panel-heading"><div><h2>Proximity radar<span className="subtle-dot" /></h2><p>{scanning ? 'Listening for BLE advertisements' : 'Press Scan to hear nearby devices'}</p></div><div className="radar-tools"><label className="small-select"><select aria-label="Radar range" value={range} onChange={(e) => setRange(Number(e.target.value))}>{[5, 15, 30, 60, 100].map((n) => <option value={n} key={n}>{n} m</option>)}</select><ChevronDown size={11} /></label><button className="icon-button expand-button" onClick={() => setDialog('radar')} aria-label="Expand proximity radar"><Maximize2 size={15} /></button></div></div><Radar devices={plottedDevices} range={range} activeName={focusedName} onSelect={inspect} animate={settings.animate && !reducedMotion} scanning={scanning} onScan={() => void beginScan()} onStop={stopScan} closestLabel={formatDistance(metrics.closest?.distance ?? null)} /><div className="radar-footer"><div className="radar-legend"><span><i className="mint" />Nearby <small>&lt; 5 m</small></span><span><i className="blue" />Mid-range <small>5-25 m</small></span><span><i className="amber" />Distant <small>&gt; 25 m</small></span></div><span className="radar-interaction"><Crosshair size={12} />Select a signal</span></div></section>{distributionPanel}</div>
            <div className="analysis-note"><Info size={13} /><span>Live BLE scan when SCAN is running. Distance is RSSI path-loss. Direction is not measured without AoA hardware.</span><button onClick={() => setDialog('help')}>Learn more<ArrowUpRight size={12} /></button></div>
            <DeviceTable devices={devices} onInspect={inspect} onExport={exportCsv} band={band} onClearBand={() => setBand(null)} />
          </>}

          {page === 'devices' && <>{metricRow}<DeviceTable fullPage devices={devices} onInspect={inspect} onExport={exportCsv} band={band} onClearBand={() => setBand(null)} /><div className="analysis-note"><Info size={13} /><span>Devices are grouped by broadcast name. Names may rotate or be reused, so this is not a count of physical devices or people.</span></div></>}

          {page === 'signals' && <>{metricRow}<div className="signal-page-charts">{distributionPanel}<section className="panel scatter-panel"><div className="panel-heading"><div><h2>Strength meets proximity</h2><p>Reported distance versus received signal strength</p></div><Crosshair size={17} className="muted" /></div><SignalScatter records={records} onSelect={(name) => { const device = devices.find((d) => d.name === name); if (device) inspect(device); }} /><div className="chart-hint"><Info size={12} /><span>Distance may itself have been calculated from RSSI</span></div></section></div><div className="session-insights"><div className="section-title-row"><Activity size={17} /><h2>Reading this session</h2></div><div className="insight-columns"><div><span className="eyebrow">SIGNAL QUALITY</span><h3>{metrics.signalCount ? `${Math.round(metrics.weak / metrics.signalCount * 100)}% of observations are weak` : 'No RSSI values recorded'}</h3><p>Signals below -85 dBm are sensitive to interference and obstruction. Distance estimates become less reliable.</p></div><div><span className="eyebrow">REPEATED BROADCASTS</span><h3>{devices.filter((d) => d.records.length > 1).length} names appear more than once</h3><p>Repeated labels link observations in this export. They do not prove persistent device identity.</p></div><div><span className="eyebrow">RECORDING CONTEXT</span><h3>{metrics.locations} capture coordinate pairs</h3><p>Coordinates locate the scanner. The radar combines reported bearings relative to each observation's origin.</p></div></div></div><DeviceTable devices={devices} onInspect={inspect} onExport={exportCsv} band={band} onClearBand={() => setBand(null)} /></>}

          {page === 'sessions' && <div className="sessions-page"><div className="sessions-toolbar"><span>{datasets.length} recording sessions <span className="muted">/ stored on this device</span></span><div className="search-input"><Search size={15} /><input aria-label="Search sessions" placeholder="Search sessions..." value={sessionQuery} onChange={(e) => setSessionQuery(e.target.value)} /></div></div><section className="panel sessions-panel"><div className="sessions-table-head"><span>Recording session</span><span>Observations</span><span>Devices</span><span>Source</span><span /></div>{datasets.filter((d) => d.name.toLowerCase().includes(sessionQuery.toLowerCase())).map((dataset) => <div className={`session-row ${dataset.id === active.id ? 'current-session' : ''}`} key={dataset.id}><div className="session-row-name"><span className="file-icon">{dataset.source === 'scan' ? <Radio size={21} /> : <FileSpreadsheet size={21} />}</span><div><button onClick={() => { selectSession(dataset.id); navigate('overview'); }}>{dataset.name}{dataset.id === active.id && <span className="current-label">Current</span>}</button><p>{dateRange(dataset.records)}</p></div></div><span className="mono">{dataset.records.length}</span><span className="mono">{trackDevices(dataset.records, settings.environment).length}</span><span className="source-label">{dataset.source === 'scan' ? 'Live scan' : dataset.source === 'paste' ? 'Pasted data' : 'Imported file'}</span><div className="session-row-actions"><button className="icon-button" aria-label={`Open ${dataset.name}`} onClick={() => { selectSession(dataset.id); navigate('overview'); }}><ArrowUpRight size={17} /></button><button className="icon-button danger-hover" aria-label={`Delete ${dataset.name}`} onClick={() => { setDeleteTarget(dataset); setDialog('delete'); }}><Trash2 size={15} /></button></div></div>)}{!datasets.some((d) => d.name.toLowerCase().includes(sessionQuery.toLowerCase())) && <div className="empty-state"><Search size={26} /><h3>No matching sessions</h3><p>Try a different file name.</p><button className="text-button" onClick={() => setSessionQuery('')}>Clear search</button></div>}<button className="add-session-row" onClick={() => setDialog('import')}><Plus size={17} />Import another recording<ArrowRight size={15} /></button></section><div className="session-storage-note"><ShieldCheck size={26} strokeWidth={1.3} /><div><h3>A workspace that stays yours.</h3><p>Your sessions are {settings.persist ? 'saved in this browser' : 'kept in memory until you close this tab'}. No account, no cloud, no data uploads. {settings.persist && 'Clearing browser storage will remove imported sessions.'}</p><button className="text-button" onClick={() => setDialog('settings')}>Manage local storage<ArrowRight size={13} /></button></div></div></div>}

          {page === 'raw' && <div className="raw-page"><section className="panel raw-panel"><div className="raw-toolbar"><div className="segmented-control"><button className={rawView === 'table' ? 'active' : ''} onClick={() => setRawView('table')}><Database size={14} />Table</button><button className={rawView === 'json' ? 'active' : ''} onClick={() => setRawView('json')}><Braces size={14} />JSON</button></div><div className="table-tools"><div className="search-input"><Search size={15} /><input aria-label="Search raw observations" placeholder="Search all fields..." value={rawQuery} onChange={(e) => setRawQuery(e.target.value)} /></div><button className="button button-small" onClick={async () => { try { await copyText(rawView === 'table' ? toCsv(rawRecords) : JSON.stringify(rawRecords, null, 2)); notify('Observations copied to clipboard.'); } catch (e) { notify(e instanceof Error ? e.message : 'Clipboard unavailable.'); } }}><Copy size={14} /><span>Copy</span></button><button className="button button-small" onClick={() => exportCsv(rawRecords)}><Download size={14} /><span>CSV</span></button></div></div><div className="raw-description"><span className="small-dot mint" />{rawRecords.length} normalized observations <span>/</span> Full precision preserved <span>/</span> Timestamps in UTC</div>{rawView === 'table' ? <><div className="table-scroll"><table className="raw-table"><thead><tr>{['name', 'dist (m)', 'rssi (dBm)', 'bearing', 'timestamp', 'lat', 'lon'].map((name) => <th key={name}>{name}</th>)}</tr></thead><tbody>{rawRecords.slice((rawPage - 1) * 12, rawPage * 12).map((r) => <tr key={r.id}>{[r.name, r.distance, r.rssi, r.bearing, r.timestamp, r.lat, r.lon].map((v, index) => <td key={index}>{v === null ? <span className="null-value">null</span> : String(v)}</td>)}</tr>)}</tbody></table>{!rawRecords.length && <div className="empty-state compact"><Search size={25} /><h3>No matching observations</h3><button className="text-button" onClick={() => setRawQuery('')}>Clear search</button></div>}</div><div className="table-pagination"><span>{rawRecords.length} observations</span><div><span>Page {rawPage} of {rawPages}</span><button className="icon-button" aria-label="Previous observations" disabled={rawPage <= 1} onClick={() => setRawPage(rawPage - 1)}><ChevronLeft size={16} /></button><button className="icon-button" aria-label="Next observations" disabled={rawPage >= rawPages} onClick={() => setRawPage(rawPage + 1)}><ChevronRight size={16} /></button></div></div></> : <pre className="raw-json json-code">{JSON.stringify(rawRecords, null, 2)}</pre>}</section><div className="analysis-note"><Info size={13} /><span>Missing values remain null. Exact duplicates are removed on import. Original CSV exports do not include beacon payloads.</span></div></div>}
          {page === 'identities' && <div className="identity-page">{metricRow}<AiPanel apiKey={settings.groqKey} devices={devices} records={records} onNeedKey={() => setDialog('settings')} /><section className="panel sessions-panel"><div className="sessions-table-head admin-head"><span>Identity</span><span>Aliases</span><span>Seen</span><span>Confidence</span><span>Matched on</span><span /></div>{devices.map((device) => <div className="session-row" key={device.identityKey}><div className="session-row-name"><span className="file-icon"><Fingerprint size={18} /></span><div><button onClick={() => inspect(device)}>{device.name}</button><p className="mono">{device.identityKey}</p></div></div><span className="source-label">{device.aliases.length > 1 ? device.aliases.join(' · ') : '—'}</span><span className="mono">{device.appearances}</span><span className="source-label">{device.identityConfidence}</span><span className="source-label">{device.identitySources.join(', ')}</span><div className="session-row-actions"><button className="icon-button" aria-label={`Inspect ${device.name}`} onClick={() => inspect(device)}><ArrowUpRight size={17} /></button></div></div>)}</section><p className="analysis-note">Repeats are BLE identifier matches. Person- labels are not people. {ledger.merged} alias groups · {ledger.repeats} seen more than once.</p></div>}
          {page === 'admin' && user.role === 'admin' && <AdminDashboard cloudUsers={cloudUsers} cloudError={cloudError} onOpen={(entry) => { setViewing(entry); setDatasets(entry.datasets.length ? entry.datasets : [createScanSession()]); setActiveId(entry.activeId || entry.datasets[0]?.id); setPage('overview'); notify(`Opened ${entry.displayName}'s published scans.`); }} />}
          {page === 'point' && user.role === 'admin' && <PointMapView liveDatasets={datasets} environment={settings.environment} currentUsername={user.username} cloudUsers={cloudUsers} />}
          {page === 'point' && user.role !== 'admin' && <div className="empty-state panel"><Shield size={26} /><h3>Admin only</h3><p>P.O.I.N.T. is available to admin consoles.</p></div>}
          {page === 'manuals' && <Manuals />}
          {page === 'native' && <NativeBuilds />}
        </motion.div>
        <footer className="workspace-footer"><span><BrandMark small />PROXICORE POINT <span className="footer-slash">/</span> PERSON OF INTEREST TRACKING TOOL</span><span><LockKeyhole size={11} />Processed locally. Never uploaded.<span className="version">v1.0</span></span></footer>
      </main>
    </div>

    <AnimatePresence>
      {dialog === 'import' && <ImportDialog key="import" onClose={() => setDialog(null)} onImport={importRecords} onReference={() => undefined} />}
      {inspected && <DeviceDrawer key={inspected.name} device={inspected} onClose={() => setInspectedName(null)} onToast={notify}  />}
      {dialog === 'radar' && <Modal key="radar" title="Proximity radar" eyebrow="RECORDED SIGNALS / COMPOSITE VIEW" onClose={() => setDialog(null)} className="radar-modal"><div className="expanded-radar-toolbar"><span>{plottedDevices.length} devices with latest observations</span><label className="small-select"><select aria-label="Expanded radar range" value={range} onChange={(e) => setRange(Number(e.target.value))}>{[5, 15, 30, 60, 100].map((n) => <option value={n} key={n}>{n} m range</option>)}</select><ChevronDown size={13} /></label></div><Radar large devices={plottedDevices} range={range} activeName={focusedName} onSelect={inspect} animate={settings.animate && !reducedMotion} scanning={scanning} onScan={() => void beginScan()} onStop={stopScan} closestLabel={formatDistance(metrics.closest?.distance ?? null)} /><div className="radar-modal-note"><Info size={14} />Positions are relative to each capture origin. Select a signal to inspect its record.</div></Modal>}
      {dialog === 'export' && <Modal key="export" title="Export your analysis" eyebrow="TAKE YOUR INSIGHTS WITH YOU" onClose={() => setDialog(null)} className="export-modal"><p className="modal-description">Export the active date range from <strong>{active.name}</strong>.</p><div className="modal-body"><div className="export-options">{([{ key: 'html', title: 'Analysis report', text: 'A printable HTML summary with all observations', Icon: FileText }, { key: 'csv', title: 'CSV observations', text: 'The original seven columns, spreadsheet-ready', Icon: FileSpreadsheet }, { key: 'json', title: 'JSON with full details', text: 'Measurements, metadata, and available beacon fields', Icon: FileJson }] as const).map(({ key, title, text, Icon }) => <button className={`export-option ${exportKind === key ? 'selected' : ''}`} key={key} onClick={() => setExportKind(key)} aria-pressed={exportKind === key}><Icon size={23} strokeWidth={1.5} /><span><strong>{title}</strong><small>{text}</small></span><span className="radio-indicator">{exportKind === key && <span />}</span></button>)}</div><div className="export-summary"><span>{records.length} observations</span><span>{devices.length} unique broadcast names</span></div><div className="local-note"><ShieldCheck size={15} /><span>Your report is generated locally on your device.</span></div></div><div className="modal-footer"><button className="button" onClick={() => setDialog(null)}>Cancel</button><button className="button button-primary" onClick={exportReport}><Download size={16} />Download {exportKind === 'html' ? 'report' : exportKind.toUpperCase()}</button></div></Modal>}
      {dialog === 'help' && <Modal key="help" title="Understand what is nearby." eyebrow="THE POINT FIELD GUIDE" onClose={() => setDialog(null)} className="help-modal"><p className="modal-description">Read the measurements with confidence. Know their limits.</p><div className="modal-body help-body"><div className="help-steps"><div><span>01</span><section><h3>Bring your observations</h3><p>Import a POINT CSV, full JSON device record, or screenshot. Review extracted screenshot text before analyzing. Duplicate observations are removed automatically.</p></section></div><div><span>02</span><section><h3>Explore the signal</h3><p>Select a radar point or table row to inspect a device. Click a distribution bar to filter results. Press SCAN on the radar to listen for nearby BLE advertisements. Import remains available for your own capture files.</p></section></div><div><span>03</span><section><h3>Keep the context</h3><p>Live scanning uses the Web Bluetooth scanning API when the browser allows it. It does not identify people or verify precise locations.</p></section></div></div><div className="help-faq"><details open><summary>What does a "Person-" label mean?<ChevronDown size={16} /></summary><p>It is a software-generated broadcast label, not evidence of a person or their identity. Broadcast names and identifiers may rotate, be reused, or be spoofed.</p></details><details><summary>Can I trust distance and direction?<ChevronDown size={16} /></summary><p>RSSI-based distance varies with calibration, walls, reflections, and interference. Ordinary BLE signal strength does not establish bearing. Bearings here are unverified source values. The radar combines records from different times and scanner locations.</p></details><details><summary>What do the coordinates represent?<ChevronDown size={16} /></summary><p>The latitude and longitude in a POINT CSV are the scanner's recorded position. They are not the detected device's GPS coordinates. Nearby coordinate pairs can also reflect GPS drift.</p></details><details><summary>What can beacon payloads tell me?<ChevronDown size={16} /></summary><p>Recognized iBeacon and Eddystone headers expose protocol fields. Apple company ID 0x004c identifies a manufacturer namespace, not a particular model, owner, or person. Eddystone frame 0x40 remains unknown. A TX power value of -128 is treated as unavailable, not as a reliable calibration value.</p></details><details><summary>Where is my data stored?<ChevronDown size={16} /></summary><p>Files and images are processed in this browser. Imported sessions are saved in local browser storage unless disabled in Settings. The OCR engine and language model download on first use; your screenshots are not sent to them. Clearing site data removes saved sessions.</p></details></div><div className="help-sample-actions"><button className="button button-small" onClick={() => { setDialog(null); void beginScan(); }}><Radio size={14} />Start live scan</button></div><div className="keyboard-help"><span><kbd>I</kbd>Import data</span><span><kbd>?</kbd>Open this guide</span><span><kbd>Esc</kbd>Close dialog</span></div></div></Modal>}
      {dialog === 'settings' && <Modal key="settings" title="Workspace settings" eyebrow="YOUR DEVICE. YOUR CHOICE." onClose={() => { setDialog(null); setResetConfirm(false); }} className="settings-modal"><div className="modal-body"><div className="settings-row"><div><h3>Remember this workspace</h3><p>Save imported sessions in this browser. Turn off to keep data only until the tab closes.</p></div><Toggle checked={settings.persist} label="Save workspace in local storage" onChange={(persist) => setSettings((old) => ({ ...old, persist }))} /></div><div className="settings-row"><div><h3>Radar animation</h3><p>A subtle sweep to guide the eye. This is a visual aid, not live scanning.</p></div><Toggle checked={settings.animate} label="Animate radar sweep" onChange={(animate) => setSettings((old) => ({ ...old, animate }))} /></div>
<div className="settings-row"><div><h3>Radar audio</h3><p>Soft proximity tones. Closer estimated signals ping higher and more often.</p></div><Toggle checked={settings.audio} label="Enable radar audio" onChange={(audioOn) => { if (audioOn) void audio.current.start().then(() => setSettings((old) => ({ ...old, audio: true }))).catch((e) => notify(e instanceof Error ? e.message : 'Audio unavailable.')); else { audio.current.stop(); setSettings((old) => ({ ...old, audio: false })); } }} /></div>
<div className="settings-row"><div><h3>Path-loss environment</h3><p>Used for log-distance ranging. Open n=2.0, indoor 2.7, dense 3.5.</p></div><select className="setting-select" aria-label="Path-loss environment" value={settings.environment} onChange={(e) => setSettings((old) => ({ ...old, environment: e.target.value as Environment }))}><option value="open">Open</option><option value="indoor">Indoor</option><option value="dense">Dense indoor</option></select></div>
<div className="settings-row"><div><h3>Groq API key</h3><p>Stored only in this browser. Used for live session analysis. Never sent with screenshots.</p></div><input className="setting-input" type="password" autoComplete="off" placeholder="gsk_..." value={settings.groqKey} onChange={(e) => setSettings((old) => ({ ...old, groqKey: e.target.value }))} /></div>
<CloudSettings onStatus={() => undefined} />
<div className="settings-info"><div><span>Processing</span><strong>In your browser</strong></div><div><span>Time zone</span><strong>UTC</strong></div><div><span>Saved observations</span><strong>{datasets.reduce((sum, d) => sum + d.records.length, 0)}</strong></div><div><span>Version</span><strong>ProxiCore POINT 1.0</strong></div></div><div className="reset-section"><h3>Start fresh</h3><p>Clear imported and scanned sessions from this browser. This cannot be undone.</p>{resetConfirm ? <div className="reset-confirm"><span>Delete imported data?</span><button className="button button-small button-danger" onClick={resetWorkspace}>Yes, reset workspace</button><button className="text-button" onClick={() => setResetConfirm(false)}>Cancel</button></div> : <button className="button button-small danger-hover" onClick={() => setResetConfirm(true)}><RotateCcw size={14} />Reset workspace</button>}</div></div><div className="modal-footer"><span className="settings-saved"><Check size={13} />Preferences apply automatically</span><button className="button button-primary" onClick={() => { setDialog(null); setResetConfirm(false); }}>Done</button></div></Modal>}
      {dialog === 'delete' && deleteTarget && <Modal key="delete" title="Delete this session?" onClose={() => setDialog(null)} className="delete-modal"><div className="modal-body"><p className="delete-description"><strong>{deleteTarget.name}</strong> and its {deleteTarget.records.length} observations will be removed from this workspace. Your original file will not be affected.</p>{isCloudConfigured() && <p className="muted">This session is synced to Supabase — deleting here removes it for <strong>every connected console</strong>, not just this device.</p>}{datasets.length === 1 && <p className="muted">An empty live scan session will be created so you can keep scanning.</p>}</div><div className="modal-footer"><button className="button" onClick={() => setDialog(null)}>Keep session</button><button className="button button-danger" onClick={() => { const targetId = deleteTarget.id; if (isCloudConfigured()) void deleteSessionFromCloud(targetId).catch((e) => notify(e instanceof Error ? e.message : 'Cloud delete failed — it may reappear after sync.')); const remaining = datasets.filter((d) => d.id !== targetId); setDatasets(remaining.length ? remaining : [createScanSession()]); if (active.id === targetId) selectSession(remaining[0]?.id || createScanSession().id); setDeleteTarget(null); setDialog(null); notify(isCloudConfigured() ? 'Session deleted everywhere.' : 'Recording session removed.'); }}><Trash2 size={15} />Delete session</button></div></Modal>}
    </AnimatePresence>
    <AnimatePresence>{toast && <motion.div key="toast" className="toast" role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}><CheckCircle2 size={18} /><span>{toast}</span><button className="icon-button" onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={14} /></button></motion.div>}</AnimatePresence>
  </div>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => currentUser());
  if (!user) return <LoginScreen onLogin={setUser} />;
  return <Workspace key={user.id} user={user} onLogout={() => { logout(); setUser(null); }} />;
}