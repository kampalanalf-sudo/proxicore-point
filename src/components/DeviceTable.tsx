import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowDownUp, Bluetooth, ChevronDown, ChevronLeft, ChevronRight, Cpu, Download, Radio, ScanLine, Search, SlidersHorizontal, Smartphone, X } from 'lucide-react';
import { KIND_COLORS, compass, formatDate, formatDistance, formatTime, strength, type Device, type DeviceKind, type Observation } from '../lib/data';
import { bandLabel, matchesBand, type SignalBand } from './Visualizations';

export function DeviceGlyph({ kind, size = 16 }: { kind: DeviceKind; size?: number }) {
  const Icon = kind === 'BLE' ? Bluetooth : kind === 'Service' ? Radio : kind === 'Manufacturer' ? Cpu : kind === 'Named device' ? Smartphone : ScanLine;
  return <Icon size={size} strokeWidth={1.7} />;
}

export function SignalBars({ rssi }: { rssi: number | null }) {
  const bars = rssi === null ? 0 : rssi >= -65 ? 4 : rssi >= -75 ? 3 : rssi >= -90 ? 2 : 1;
  return <span className={`signal-bars strength-${strength(rssi).toLowerCase()}`} aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} style={{ height: `${4 + i * 3}px` }} className={i < bars ? 'filled' : ''} />)}</span>;
}

interface Props {
  devices: Device[];
  onInspect: (device: Device) => void;
  onExport: (records: Observation[]) => void;
  band: SignalBand | null;
  onClearBand: () => void;
  fullPage?: boolean;
}

export function DeviceTable({ devices, onInspect, onExport, band, onClearBand, fullPage = false }: Props) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');
  const [kind, setKind] = useState('all');
  const [signal, setSignal] = useState('all');
  const [sort, setSort] = useState('recent');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const pageSize = fullPage ? 12 : 7;
  const filtered = useMemo(() => {
    const result = devices.filter((d) =>
      d.name.toLowerCase().includes(query.toLowerCase()) &&
      (tab !== 'nearby' || (d.latest.distance !== null && d.latest.distance < 5)) &&
      (tab !== 'repeated' || d.records.length > 1) &&
      (kind === 'all' || d.kind === kind) &&
      (signal === 'all' || strength(d.latest.rssi) === signal) &&
      matchesBand(d.latest, band),
    );
    return result.sort((a, b) => sort === 'distance' ? (a.latest.distance ?? Infinity) - (b.latest.distance ?? Infinity)
      : sort === 'rssi' ? (b.latest.rssi ?? -Infinity) - (a.latest.rssi ?? -Infinity)
      : sort === 'name' ? a.name.localeCompare(b.name)
      : sort === 'observations' ? b.records.length - a.records.length
      : (b.latest.timestamp ? Date.parse(b.latest.timestamp) : 0) - (a.latest.timestamp ? Date.parse(a.latest.timestamp) : 0));
  }, [devices, query, tab, kind, signal, sort, band]);
  useEffect(() => { setPage(1); }, [query, tab, kind, signal, sort, band, devices]);
  useEffect(() => { setSelected(new Set()); }, [devices]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const toggle = (name: string) => setSelected((old) => { const next = new Set(old); if (next.has(name)) next.delete(name); else next.add(name); return next; });
  const allVisible = visible.length > 0 && visible.every((d) => selected.has(d.name));
  const filterCount = Number(kind !== 'all') + Number(signal !== 'all') + Number(!!band);
  return <section className="panel device-panel" aria-labelledby="device-explorer-title">
    <div className="device-panel-heading">
      <div className="section-title-row"><h2 id="device-explorer-title">Device explorer</h2><span className="count-label">{devices.length}</span></div>
      <div className="table-tools">
        {selected.size > 0 && <button className="button button-small button-accent-quiet" onClick={() => onExport(devices.filter((d) => selected.has(d.name)).flatMap((d) => d.records))}><Download size={14} />Export {selected.size}</button>}
        <div className="search-input"><Search size={15} /><input aria-label="Search devices" placeholder="Search devices..." value={query} onChange={(e) => setQuery(e.target.value)} />{query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}><X size={13} /></button>}</div>
        <button className={`button button-small filter-button ${showFilters || filterCount ? 'is-active' : ''}`} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><SlidersHorizontal size={14} /><span>Filters</span>{filterCount > 0 && <span className="filter-count">{filterCount}</span>}</button>
      </div>
    </div>
    {showFilters && <div className="filter-row">
      <label>Device type<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All types</option>{Object.keys(KIND_COLORS).map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>Signal quality<select value={signal} onChange={(e) => setSignal(e.target.value)}><option value="all">Any signal</option><option>Strong</option><option>Moderate</option><option>Weak</option><option>Unknown</option></select></label>
      <button className="text-button" onClick={() => { setKind('all'); setSignal('all'); onClearBand(); }}>Reset filters</button>
    </div>}
    {band && <div className="active-filter"><span>{bandLabel(band)}</span><button aria-label="Clear chart filter" onClick={onClearBand}><X size={13} /></button><span className="muted">Filtering latest observations</span></div>}
    <div className="table-tab-row">
      <div className="line-tabs" role="tablist" aria-label="Device groups">
        {[['all', 'All devices', devices.length], ['nearby', 'Nearby', devices.filter((d) => d.latest.distance !== null && d.latest.distance < 5).length], ['repeated', 'Repeated', devices.filter((d) => d.records.length > 1).length]].map(([key, label, count]) => <button key={key} className={tab === key ? 'active' : ''} role="tab" aria-selected={tab === key} onClick={() => setTab(String(key))}>{label}<span>{count}</span></button>)}
      </div>
      <label className="sort-select"><ArrowDownUp size={13} /><select aria-label="Sort devices" value={sort} onChange={(e) => setSort(e.target.value)}><option value="recent">Last seen</option><option value="distance">Closest first</option><option value="rssi">Strongest signal</option><option value="name">Name A-Z</option><option value="observations">Most observations</option></select><ChevronDown size={12} /></label>
    </div>
    <div className="table-scroll">
      <table className="device-table">
        <thead><tr>
          <th className="checkbox-cell"><input type="checkbox" aria-label="Select all devices on this page" checked={allVisible} onChange={() => setSelected((old) => { const next = new Set(old); visible.forEach((d) => allVisible ? next.delete(d.name) : next.add(d.name)); return next; })} /></th>
          <th><button onClick={() => setSort('name')}>Device name {sort === 'name' && <ArrowDown size={12} />}</button></th>
          <th>Type</th>
          <th><button onClick={() => setSort('rssi')}>Signal strength {sort === 'rssi' && <ArrowDown size={12} />}</button></th>
          <th><button onClick={() => setSort('distance')}>Distance {sort === 'distance' && <ArrowDown size={12} />}</button></th>
          <th>Bearing</th>
          <th><button onClick={() => setSort('recent')}>Last seen {sort === 'recent' && <ArrowDown size={12} />}</button></th><th className="row-end" />
        </tr></thead>
        <tbody>{visible.map((device) => <tr key={device.name} onClick={() => onInspect(device)} className={selected.has(device.name) ? 'row-selected' : ''}>
          <td className="checkbox-cell" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${device.name}`} checked={selected.has(device.name)} onChange={() => toggle(device.name)} /></td>
          <td><button className="device-name-button" onClick={(e) => { e.stopPropagation(); onInspect(device); }}><span className="device-glyph" style={{ color: KIND_COLORS[device.kind] }}><DeviceGlyph kind={device.kind} /></span><span className="truncate device-name">{device.name}</span>{device.records.length > 1 && <span className="repeat-count" title={`${device.records.length} observations`}>{device.records.length}</span>}{'aliases' in device && Array.isArray((device as { aliases?: string[] }).aliases) && (device as { aliases: string[] }).aliases.length > 1 && <span className="repeat-count alias-count" title={(device as { aliases: string[] }).aliases.join(', ')}>aliases</span>}</button></td>
          <td><span className="device-kind" style={{ color: KIND_COLORS[device.kind] }}>{device.kind}</span></td>
          <td><span className="rssi-value"><SignalBars rssi={device.latest.rssi} /><span className="mono">{device.latest.rssi === null ? '--' : Math.round(device.latest.rssi)} <span className="unit">dBm</span></span></span></td>
          <td className={`mono distance-value ${device.latest.distance !== null && device.latest.distance < 5 ? 'text-accent' : ''}`}>{formatDistance(device.latest.distance)}</td>
          <td><span className="bearing-value"><span className="bearing-arrow" style={{ transform: `rotate(${device.latest.bearing ?? 0}deg)` }} aria-hidden="true">&#8593;</span><span className="mono">{device.latest.bearing === null ? '--' : `${Math.round(device.latest.bearing)}\u00b0`}<span className="compass-label">{compass(device.latest.bearing)}</span></span></span></td>
          <td className="last-seen" title={formatDate(device.latest.timestamp)}>{formatTime(device.latest.timestamp)}<span className="utc-label">{device.latest.timestamp ? 'UTC' : ''}</span></td>
          <td className="row-end"><ChevronRight size={15} /></td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <div className="empty-state compact"><Search size={27} /><h3>No matching devices</h3><p>Try another search or clear your filters.</p><button className="button button-small" onClick={() => { setQuery(''); setTab('all'); setKind('all'); setSignal('all'); onClearBand(); }}>Clear all filters</button></div>}
    </div>
    <div className="table-pagination"><span>{filtered.length ? `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, filtered.length)}` : '0'} of {filtered.length} devices</span><div><span>Page {page} of {pages}</span><button className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><button className="icon-button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div></div>
  </section>;
}