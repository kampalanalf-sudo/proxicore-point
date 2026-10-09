import { useId, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Play, Square } from 'lucide-react';
import { distanceColor, formatDistance, hash, type Device, type Observation } from '../lib/data';

export interface SignalBand { kind: 'rssi' | 'distance'; index: number }

const rssiRanges = [[-Infinity, -95], [-95, -85], [-85, -75], [-75, -65], [-65, Infinity]];
const distanceRanges = [[-1, 5], [5, 15], [15, 30], [30, 45], [45, Infinity]];

export function matchesBand(record: Observation, band: SignalBand | null): boolean {
  if (!band) return true;
  const value = band.kind === 'rssi' ? record.rssi : record.distance;
  const [min, max] = (band.kind === 'rssi' ? rssiRanges : distanceRanges)[band.index];
  return value !== null && value > min && value <= max;
}

export function bandLabel(band: SignalBand): string {
  const labels = band.kind === 'rssi'
    ? ['RSSI at or below -95 dBm', 'RSSI -95 to -85 dBm', 'RSSI -85 to -75 dBm', 'RSSI -75 to -65 dBm', 'RSSI above -65 dBm']
    : ['Distance up to 5 m', 'Distance 5-15 m', 'Distance 15-30 m', 'Distance 30-45 m', 'Distance above 45 m'];
  return labels[band.index];
}

function layoutAngle(device: Device): number {
  if (device.latest.bearing !== null) return device.latest.bearing;
  return parseInt(hash(device.name).slice(0, 4), 16) % 360;
}

interface RadarProps {
  devices: Device[];
  range: number;
  activeName: string | null;
  onSelect: (device: Device) => void;
  animate?: boolean;
  large?: boolean;
  scanning?: boolean;
  onScan?: () => void;
  onStop?: () => void;
  closestLabel?: string;
}

export function Radar({ devices, range, activeName, onSelect, animate = true, large = false, scanning = false, onScan, onStop, closestLabel }: RadarProps) {
  const id = useId().replace(/:/g, '');
  const [hover, setHover] = useState<string | null>(null);
  const plotted = devices.filter((d) => d.latest.distance !== null && d.latest.distance <= range);
  const active = plotted.find((d) => d.name === hover) || plotted.find((d) => d.name === activeName);
  const position = (d: Device) => {
    const radians = layoutAngle(d) * Math.PI / 180;
    const radius = Math.max(8, Math.min(138, (d.latest.distance || 0) / range * 138));
    return { x: 310 + Math.sin(radians) * radius, y: 164 - Math.cos(radians) * radius };
  };
  const activePosition = active ? position(active) : null;
  return (
    <div className={`radar-block ${large ? 'radar-large' : ''}`}>
    <div className="radar-visual">
      <svg viewBox="0 0 620 328" role="group" aria-label={`Live proximity radar. ${plotted.length} devices within ${range} meters.`}>
        <defs>
          <radialGradient id={`${id}-field`}>
            <stop offset="0%" stopColor="#193f38" stopOpacity=".29" />
            <stop offset="100%" stopColor="#11211f" stopOpacity=".12" />
          </radialGradient>
          <linearGradient id={`${id}-sweep`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#71e6cb" stopOpacity="0" />
            <stop offset="100%" stopColor="#71e6cb" stopOpacity=".09" />
          </linearGradient>
          <pattern id={`${id}-grid`} width="23" height="23" patternUnits="userSpaceOnUse">
            <path d="M 23 0 L 0 0 0 23" fill="none" stroke="#263a3d" strokeWidth=".6" opacity=".24" />
          </pattern>
          <clipPath id={`${id}-clip`}><circle cx="310" cy="164" r="138" /></clipPath>
          <filter id={`${id}-glow`} x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        <rect width="620" height="328" fill={`url(#${id}-grid)`} />
        <circle cx="310" cy="164" r="138" fill={`url(#${id}-field)`} />
        {[34.5, 69, 103.5, 138].map((r, index) => (
          <g key={r}>
            <circle cx="310" cy="164" r={r} fill="none" stroke={index === 3 ? '#3a625d' : '#2b4443'} strokeOpacity={index === 3 ? '.8' : '.7'} strokeWidth={index === 3 ? '1' : '.8'} />
            <text x="315" y={164 - r + 12} className="radar-scale">{Math.round(range / 4 * (index + 1))} m</text>
          </g>
        ))}
        <circle cx="310" cy="164" r="147" fill="none" stroke="#2a3b3e" strokeWidth=".8" strokeDasharray="1 7" />
        {Array.from({ length: 24 }, (_, index) => {
          const angle = index * 15 * Math.PI / 180;
          return <line key={index} x1={310 + Math.sin(angle) * 141} y1={164 + Math.cos(angle) * 141} x2={310 + Math.sin(angle) * (index % 6 === 0 ? 148 : 144)} y2={164 + Math.cos(angle) * (index % 6 === 0 ? 148 : 144)} stroke="#57706e" strokeWidth=".8" />;
        })}
        <g clipPath={`url(#${id}-clip)`} stroke="#2b4544" strokeWidth=".8" strokeDasharray="3 4" opacity=".8">
          <path d="M310 26V302M172 164H448" />
          <path d="M212 66L408 262M212 262L408 66" opacity=".38" />
        </g>
        {animate && scanning && <g className="radar-sweep">
          <path d="M310 164L241 44.5A138 138 0 0 1 310 26Z" fill={`url(#${id}-sweep)`} />
          <path d="M310 164V26" stroke="#77ead0" strokeWidth=".8" opacity=".32" />
        </g>}
        <text x="310" y="10" textAnchor="middle" className="radar-cardinal north">N</text>
        <text x="310" y="324" textAnchor="middle" className="radar-cardinal">S</text>
        <text x="151" y="168" textAnchor="middle" className="radar-cardinal">W</text>
        <text x="469" y="168" textAnchor="middle" className="radar-cardinal">E</text>
        <text x="21" y="23" className="radar-corner">{scanning ? 'LIVE SCAN' : 'DISTANCE VIEW'}</text>
        <text x="21" y="38" className="radar-corner faint">RSSI PATH LOSS · NO AOA</text>
        <text x="598" y="23" textAnchor="end" className="radar-corner">{plotted.length} SIGNALS</text>
        <text x="598" y="38" textAnchor="end" className="radar-corner faint">{range} M RANGE</text>
        {plotted.map((device, index) => {
          const { x, y } = position(device);
          const isActive = active?.name === device.name;
          const color = distanceColor(device.latest.distance);
          return <g key={device.name} tabIndex={0} role="button" aria-label={`Inspect ${device.name}, ${formatDistance(device.latest.distance)}`} className="radar-point" onMouseEnter={() => setHover(device.name)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(device.name)} onBlur={() => setHover(null)} onClick={() => onSelect(device)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(device); } }}>
            <title>{device.name}: {formatDistance(device.latest.distance)}, {device.latest.rssi} dBm</title>
            <circle cx={x} cy={y} r="9" fill="transparent" />
            {isActive && <circle cx={x} cy={y} r="9" fill={color} opacity=".27" filter={`url(#${id}-glow)`} />}
            <circle cx={x} cy={y} r={isActive ? 4.6 : index % 5 === 0 ? 3.1 : 2.5} fill={isActive ? '#bcffec' : color} opacity={isActive ? 1 : .8} stroke={isActive ? '#081915' : '#101b23'} strokeWidth="1" />
            {isActive && <circle cx={x} cy={y} r="9" fill="none" stroke={color} strokeWidth=".8" opacity=".7" />}
          </g>;
        })}
        <circle cx="310" cy="164" r="3.2" fill="#b5c3c4" stroke="#10201f" strokeWidth="1.5" />
        {active && activePosition && <g className="radar-label" pointerEvents="none">
          <path d={`M${activePosition.x + 9} ${activePosition.y}l25 -23h87`} fill="none" stroke="#83dbbf" strokeWidth=".65" opacity=".6" />
          <text x={activePosition.x + 38} y={activePosition.y - 31} fill="#b6e7d9" fontSize="10" fontFamily="var(--font-mono)">{active.name.length > 16 ? `${active.name.slice(0, 14)}...` : active.name}</text>
          <text x={activePosition.x + 38} y={activePosition.y - 10} fill="#77ead0" fontSize="10" fontFamily="var(--font-mono)">{formatDistance(active.latest.distance)}</text>
        </g>}
        {!plotted.length && <text x="310" y="210" textAnchor="middle" fill="#8a9a9f" fontSize="12">{scanning ? 'Listening for advertisements...' : 'Press SCAN to listen for nearby BLE devices'}</text>}
        <g transform="translate(22 300)">
          <circle cx="4" cy="0" r="2.5" fill="#a4b4b4" />
          <text x="14" y="3" className="radar-corner faint">CAPTURE ORIGIN</text>
        </g>
        <path d="M583 289v13h13M24 62V51h11" stroke="#344c4c" fill="none" />
      </svg>
    </div>
    {onScan && onStop && <div className="radar-scan-bar">
      <p className="radar-scan-count">{devices.length} device{devices.length === 1 ? '' : 's'}{closestLabel ? ` · closest ${closestLabel}` : ''}</p>
      <div className="radar-scan-actions">
        <button type="button" className="scan-action start" disabled={scanning} onClick={onScan}><Play size={14} />Scan</button>
        <button type="button" className="scan-action stop" disabled={!scanning} onClick={onStop}><Square size={12} />Stop</button>
      </div>
    </div>}
    </div>
  );
}

interface DistributionProps {
  records: Observation[];
  mode: 'rssi' | 'distance';
  selected: SignalBand | null;
  onSelect: (band: SignalBand | null) => void;
}

export function DistributionChart({ records, mode, selected, onSelect }: DistributionProps) {
  const id = useId().replace(/:/g, '');
  const reducedMotion = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const counts = Array.from({ length: 5 }, (_, index) => records.filter((r) => matchesBand(r, { kind: mode, index })).length);
  const max = Math.max(5, Math.ceil(Math.max(...counts) / 4) * 4);
  const labels = mode === 'rssi' ? ['<= -95', '-95 / -85', '-85 / -75', '-75 / -65', '> -65'] : ['0-5', '5-15', '15-30', '30-45', '> 45'];
  return <div className="distribution-chart">
    <svg viewBox="0 0 380 200" role="group" aria-label={`Observation distribution by ${mode === 'rssi' ? 'signal strength' : 'distance'}`}>
      <defs><linearGradient id={`${id}-bar`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#76dfc6" /><stop offset="100%" stopColor="#377f70" stopOpacity=".58" /></linearGradient></defs>
      {[0, 1, 2, 3, 4].map((i) => <g key={i}>
        <line x1="36" y1={145 - i * 30} x2="369" y2={145 - i * 30} stroke="#253139" strokeDasharray={i ? '3 4' : undefined} strokeWidth=".8" />
        <text x="25" y={149 - i * 30} textAnchor="end" className="chart-axis">{Math.round(max / 4 * i)}</text>
      </g>)}
      {counts.map((count, index) => {
        const x = 50 + index * 66;
        const height = count / max * 120;
        const isActive = selected?.kind === mode && selected.index === index;
        return <g key={index} className={`chart-bar ${isActive ? 'selected' : ''}`} tabIndex={0} role="button" aria-label={`${bandLabel({ kind: mode, index })}: ${count} observations. Click to filter.`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)} onClick={() => onSelect(isActive ? null : { kind: mode, index })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(isActive ? null : { kind: mode, index }); } }}>
          <rect x={x - 6} y="13" width="52" height="142" fill="transparent" />
          <motion.rect initial={{ height: 0, y: 145 }} animate={{ height: count ? Math.max(2, height) : 0, y: 145 - (count ? Math.max(2, height) : 0) }} transition={{ duration: reducedMotion ? 0 : .65, delay: reducedMotion ? 0 : index * .06 }} x={x} width="40" rx="3" fill={`url(#${id}-bar)`} opacity={selected && !isActive ? .4 : .68 + index * .065} stroke={isActive ? '#9cf8dd' : 'none'} />
          <text x={x + 20} y={Math.max(15, 137 - height)} textAnchor="middle" className={`chart-value ${hover === index || isActive ? 'visible' : ''}`}>{count}</text>
          <text x={x + 20} y="166" textAnchor="middle" className="chart-axis bucket-label">{labels[index]}</text>
        </g>;
      })}
      <text x="204" y="191" textAnchor="middle" className="chart-axis axis-title">{mode === 'rssi' ? 'RSSI (dBm)' : 'ESTIMATED DISTANCE (m)'}</text>
    </svg>
    <span className="chart-unit">OBSERVATIONS</span>
  </div>;
}

export function SignalScatter({ records, onSelect }: { records: Observation[]; onSelect: (name: string) => void }) {
  const points = records.filter((r) => r.rssi !== null && r.distance !== null);
  const maxDistance = points.reduce((value, r) => Math.max(value, r.distance ?? 0), 60);
  const minRssi = points.reduce((value, r) => Math.min(value, r.rssi ?? 0), -105);
  const maxRssi = points.reduce((value, r) => Math.max(value, r.rssi ?? -127), -45);
  return <div className="scatter-chart"><svg viewBox="0 0 560 270" role="group" aria-label="Reported distance compared with received signal strength">
    {[0, 1, 2, 3, 4].map((n) => <g key={n}><line x1="48" y1={220 - n * 45} x2="540" y2={220 - n * 45} stroke="#26353d" strokeDasharray="3 4" /><text x="36" y={224 - n * 45} textAnchor="end" className="chart-axis">{Math.round(maxDistance / 4 * n)} m</text></g>)}
    {[0, 1, 2, 3, 4, 5, 6].map((n) => <text key={n} x={48 + n * 82} y="242" textAnchor="middle" className="chart-axis">{Math.round(minRssi + (maxRssi - minRssi) / 6 * n)}</text>)}
    {points.map((record) => <circle key={record.id} cx={48 + ((record.rssi || 0) - minRssi) / (maxRssi - minRssi) * 492} cy={220 - (record.distance || 0) / maxDistance * 180} r="3.7" fill={distanceColor(record.distance)} opacity=".65" className="scatter-dot" onClick={() => onSelect(record.name)} tabIndex={0} role="button" aria-label={`Inspect ${record.name}`} onKeyDown={(e) => { if (e.key === 'Enter') onSelect(record.name); }}><title>{record.name}: {record.rssi?.toFixed(1)} dBm / {formatDistance(record.distance)}</title></circle>)}
    <text x="295" y="264" textAnchor="middle" className="chart-axis axis-title">RSSI (dBm)</text>
  </svg></div>;
}