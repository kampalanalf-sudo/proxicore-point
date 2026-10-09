export type DeviceKind = 'Unclassified' | 'BLE' | 'Service' | 'Manufacturer' | 'Named device';

export interface BeaconDetails {
  format?: string;
  fingerprint?: string;
  deviceId?: string;
  txPower?: number;
  status?: string;
  firstSeen?: string;
  lastSeen?: string;
  manufacturer?: string;
  companyId?: string;
  serviceUuid?: string;
  rawData?: string;
  dataKind?: 'manufacturer' | 'service';
  frameType?: string;
  note?: string;
  decodedFields?: Record<string, string>;
  // ---- Native-enriched fields (APK / EXE only) ----
  macAddress?: string;
  addressType?: string;
  isConnectable?: boolean;
  primaryPhy?: string;
  secondaryPhy?: string;
  appearance?: number;
  allManufacturerData?: Record<string, string>;
  allServiceData?: Record<string, string>;
  serviceUuids?: string[];
  nativeSource?: 'android' | 'windows' | 'web';
}

export interface Observation {
  id: string;
  name: string;
  distance: number | null;
  rssi: number | null;
  bearing: number | null;
  timestamp: string | null;
  lat: number | null;
  lon: number | null;
  beacon?: BeaconDetails;
  // ---- Native scanner context (APK / EXE) ----
  platform?: 'web' | 'android' | 'windows';
  scannerAccuracy?: number | null;
  scannerAltitude?: number | null;
  scannerSpeed?: number | null;
  scannerHeading?: number | null;
  compassHeading?: number | null;
  macAddress?: string | null;
}

export interface Dataset {
  id: string;
  name: string;
  records: Observation[];
  importedAt: string;
  source: 'scan' | 'upload' | 'paste';
  warnings: string[];
}

export interface Device {
  name: string;
  kind: DeviceKind;
  records: Observation[];
  latest: Observation;
  closest: number | null;
  averageRssi: number | null;
}

export interface ParseResult {
  records: Observation[];
  warnings: string[];
  duplicates: number;
  skipped: number;
}

export function createScanSession(): Dataset {
  const now = new Date();
  return {
    id: `scan-${now.getTime()}`,
    name: `Live scan ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    records: [],
    importedAt: now.toISOString(),
    source: 'scan',
    warnings: ['Live BLE advertisements. Distance uses log-distance path loss from RSSI. Standard BLE does not measure bearing.'],
  };
}

export const KIND_COLORS: Record<DeviceKind, string> = {
  Unclassified: '#73deca',
  BLE: '#78a9f5',
  Service: '#b99be8',
  Manufacturer: '#9ac888',
  'Named device': '#e7b878',
};

export function deviceKind(name: string): DeviceKind {
  if (/^BLE-/i.test(name)) return 'BLE';
  if (/^SVC-/i.test(name)) return 'Service';
  if (/^MFR-/i.test(name)) return 'Manufacturer';
  if (/^Person-/i.test(name) || /^[0-9A-F]{8,}$/i.test(name)) return 'Unclassified';
  return 'Named device';
}

export function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(16).padStart(8, '0');
}

function observationKey(record: Omit<Observation, 'id'>): string {
  const beacon = record.beacon;
  return JSON.stringify([
    record.name, record.distance, record.rssi, record.bearing, record.timestamp, record.lat, record.lon,
    beacon?.deviceId, beacon?.fingerprint, beacon?.firstSeen, beacon?.lastSeen,
    beacon?.rawData, beacon?.serviceUuid, beacon?.companyId,
    beacon?.format, beacon?.txPower, beacon?.status, beacon?.manufacturer,
    beacon?.dataKind, beacon?.frameType, beacon?.note,
    beacon?.decodedFields ? Object.entries(beacon.decodedFields).sort(([a], [b]) => a.localeCompare(b)) : null,
  ]);
}

export function observationId(record: Omit<Observation, 'id'>): string {
  const key = observationKey(record);
  return hash(key) + hash(`proxicore:${key}`);
}

export function deduplicate(records: Observation[]): Observation[] {
  const unique = new Map<string, Observation>();
  for (const record of records) {
    const key = observationKey(record);
    const id = observationId(record);
    const previous = unique.get(key);
    unique.set(key, { ...record, id, beacon: record.beacon || previous?.beacon });
  }
  return [...unique.values()];
}

export function groupDevices(records: Observation[]): Device[] {
  const groups = new Map<string, Observation[]>();
  for (const record of records) {
    const group = groups.get(record.name) || [];
    group.push(record);
    groups.set(record.name, group);
  }
  return [...groups.entries()].map(([name, observations]) => {
    const sorted = [...observations].sort((a, b) => (b.timestamp ? Date.parse(b.timestamp) : 0) - (a.timestamp ? Date.parse(a.timestamp) : 0));
    const distances = sorted.flatMap((r) => r.distance === null ? [] : [r.distance]);
    const rssis = sorted.flatMap((r) => r.rssi === null ? [] : [r.rssi]);
    return {
      name,
      kind: deviceKind(name),
      records: sorted,
      latest: sorted[0],
      closest: distances.length ? distances.reduce((minimum, value) => Math.min(minimum, value), Infinity) : null,
      averageRssi: rssis.length ? rssis.reduce((a, b) => a + b, 0) / rssis.length : null,
    };
  });
}

export function formatDistance(value: number | null): string {
  if (value === null) return 'Unknown';
  if (value < 1) return `${Math.round(value * 100)} cm`;
  return `${value.toFixed(value < 10 ? 2 : 1)} m`;
}

export function compass(bearing: number | null): string {
  if (bearing === null) return '--';
  return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(bearing / 22.5) % 16];
}

export function formatTime(timestamp: string | null): string {
  return timestamp ? new Date(timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' }) : 'Not recorded';
}

export function formatDate(timestamp: string | null, short = false): string {
  return timestamp ? new Date(timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(short ? {} : { year: 'numeric' }), timeZone: 'UTC' }) : 'Undated';
}

export function dateRange(records: Observation[]): string {
  const dates = records.flatMap((r) => r.timestamp ? [r.timestamp.slice(0, 10)] : []).sort();
  if (!dates.length) return 'No date recorded';
  if (dates[0] === dates[dates.length - 1]) return formatDate(dates[0]);
  return `${formatDate(dates[0], true)} - ${formatDate(dates[dates.length - 1])}`;
}

export function strength(rssi: number | null): 'Strong' | 'Moderate' | 'Weak' | 'Unknown' {
  if (rssi === null) return 'Unknown';
  return rssi >= -65 ? 'Strong' : rssi >= -85 ? 'Moderate' : 'Weak';
}

export function distanceColor(distance: number | null): string {
  return distance !== null && distance < 5 ? '#77ead0' : distance !== null && distance <= 25 ? '#73a8ec' : '#dfb477';
}

function numberIn(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const match = String(value).replace(/[\u2212\u2013]/g, '-').trim().match(/^(?:[NSEW]{1,3}\s*)?([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:\s*(?:dBm|dB|cm|m|deg|\u00b0))?$/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function distanceInMeters(value: unknown): number | null {
  const number = numberIn(value, 0, 1e6);
  return number !== null && typeof value === 'string' && /cm\s*$/i.test(value) ? number / 100 : number;
}

function timestampOf(value: unknown): string | null {
  if (!value) return null;
  const str = String(value);
  if (!/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
  return Number.isFinite(Date.parse(str)) ? new Date(str).toISOString() : null;
}

function tokenizeCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = '';
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function parseCsv(text: string): ParseResult {
  const records: Observation[] = [];
  let skipped = 0;
  let headers = ['name', 'dist', 'rssi', 'bearing', 'timestamp', 'lat', 'lon'];
  let pending: string[] = [];
  const normalize = (s: string) => s.toLowerCase().replace(/[\s_()-]/g, '');
  const flush = () => {
    if (!pending.length) return;
    const get = (...keys: string[]) => {
      const index = headers.findIndex((h) => keys.includes(normalize(h)));
      return index >= 0 ? pending[index] : undefined;
    };
    const name = get('name', 'devicename', 'localname');
    const distance = distanceInMeters(get('dist', 'distance', 'distancem', 'distanceest'));
    const rssi = numberIn(get('rssi', 'rssismoothed', 'rssidbm'), -127, 20);
    if (pending.length < 3 || !name || (distance === null && rssi === null)) { skipped++; pending = []; return; }
    const base = {
      name,
      distance,
      rssi,
      bearing: numberIn(get('bearing', 'bearingdeg', 'heading'), 0, 360),
      timestamp: timestampOf(get('timestamp', 'time', 'lastseen')),
      lat: numberIn(get('lat', 'latitude'), -90, 90),
      lon: numberIn(get('lon', 'lng', 'longitude'), -180, 180),
    };
    records.push({ ...base, id: observationId(base) });
    pending = [];
  };
  for (const raw of tokenizeCsv(text.replace(/^\uFEFF/, ''))) {
    const row = [...raw];
    if (row.some((cell) => ['rssi', 'rssidbm', 'rssismoothed', 'dist', 'distance'].includes(normalize(cell))) && row.some((cell) => ['name', 'devicename', 'localname'].includes(normalize(cell)))) {
      flush(); headers = row; continue;
    }
    if (row.length === 1 && (/^\d+\s*\/\s*\d+$/.test(row[0]) || !/^(Person-|BLE-|SVC-|MFR-|tcl_|TMD|8BAE|[\w ]+,)/i.test(row[0]))) continue;
    // PDF/OCR exports often wrap coordinates onto the next line.
    const startsRecord = row[0] && (!/^[+-]?\d*\.?\d+$/.test(row[0]) || (row.length >= 3 && numberIn(row[1], 0, 1e6) !== null && numberIn(row[2], -127, 20) !== null));
    if (pending.length && startsRecord) flush();
    while (row.length < headers.length && row[row.length - 1] === '') row.pop();
    pending.push(...row);
    if (pending.length >= headers.length) flush();
  }
  flush();
  return finishParsing(records, skipped);
}

function rawHex(value: unknown): string {
  if (typeof value === 'string') {
    const clean = value.replace(/0x/gi, '').replace(/[\s,:-]/g, '');
    return /^(?:[a-f\d]{2})+$/i.test(clean) ? clean.match(/.{2}/g)!.join(' ').toLowerCase() : '';
  }
  if (Array.isArray(value)) return value.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) ? value.map((v) => v.toString(16).padStart(2, '0')).join(' ') : '';
  if (value && typeof value === 'object' && 'data' in value) return rawHex((value as { data: unknown }).data);
  return '';
}

export function decodeBeacon(beacon: BeaconDetails): BeaconDetails {
  const result = { ...beacon };
  const bytes = (beacon.rawData || '').split(/\s+/).filter(Boolean).map((b) => parseInt(b, 16));
  if (/^(?:0x)?0*4c$|^76$/i.test(beacon.companyId || '')) result.manufacturer = 'Apple';
  if (beacon.dataKind === 'manufacturer' && bytes[0] === 2 && bytes[1] === 21 && bytes.length >= 23) {
    const hex = bytes.slice(2, 18).map((n) => n.toString(16).padStart(2, '0')).join('');
    result.format = 'iBeacon';
    result.decodedFields = {
      UUID: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
      Major: String(bytes[18] * 256 + bytes[19]),
      Minor: String(bytes[20] * 256 + bytes[21]),
    };
    result.txPower = bytes[22] > 127 ? bytes[22] - 256 : bytes[22];
  } else if (/feaa/i.test(beacon.serviceUuid || '') && bytes.length) {
    const formats: Record<number, string> = { 0: 'Eddystone-UID', 16: 'Eddystone-URL', 32: 'Eddystone-TLM', 48: 'Eddystone-EID' };
    result.format = formats[bytes[0]] || 'Eddystone-Unknown';
    result.frameType = `0x${bytes[0].toString(16).padStart(2, '0')}`;
    const signed = (value: number) => value > 127 ? value - 256 : value;
    const hex = (start: number, end: number) => bytes.slice(start, end).map((n) => n.toString(16).padStart(2, '0')).join('');
    if ([0, 16, 48].includes(bytes[0]) && bytes.length >= 2) result.txPower = signed(bytes[1]);
    if (bytes[0] === 0 && bytes.length >= 18) {
      result.decodedFields = {
        Namespace: hex(2, 12), Instance: hex(12, 18),
      };
    } else if (bytes[0] === 16 && bytes.length >= 4) {
      const schemes = ['http://www.', 'https://www.', 'http://', 'https://'];
      const expansions = ['.com/', '.org/', '.edu/', '.net/', '.info/', '.biz/', '.gov/', '.com', '.org', '.edu', '.net', '.info', '.biz', '.gov'];
      if (schemes[bytes[2]] && bytes.slice(3).every((b) => b <= 13 || (b >= 33 && b <= 126))) {
        result.decodedFields = { URL: schemes[bytes[2]] + bytes.slice(3).map((b) => expansions[b] ?? String.fromCharCode(b)).join('') };
      }
    } else if (bytes[0] === 32 && bytes.length >= 14 && bytes[1] === 0) {
      const uint32 = (offset: number) => bytes.slice(offset, offset + 4).reduce((sum, byte) => sum * 256 + byte, 0);
      result.decodedFields = {
        Battery: bytes[2] || bytes[3] ? `${bytes[2] * 256 + bytes[3]} mV` : 'Unavailable',
        Temperature: bytes[4] === 128 && bytes[5] === 0 ? 'Unavailable' : `${(signed(bytes[4]) + bytes[5] / 256).toFixed(2)} C`,
        'Advertisement count': String(uint32(6)),
        Uptime: `${(uint32(10) / 10).toFixed(1)} seconds`,
      };
    } else if (bytes[0] === 48 && bytes.length >= 10) {
      result.decodedFields = { 'Ephemeral ID': hex(2, 10) };
    }
  }
  return result;
}

function parseJson(text: string): ParseResult {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('JSON must contain a device record or an array of observations.');
  const items = Array.isArray(parsed) ? parsed : parsed.records || parsed.observations || parsed.devices || parsed.data || [parsed];
  if (!Array.isArray(items)) throw new Error('JSON should contain a device record or an array of observations.');
  const records: Observation[] = [];
  let skipped = 0;
  for (const item of items) {
    if (!item || typeof item !== 'object') { skipped++; continue; }
    const identity = item.identity || {};
    const signal = item.signal || {};
    const asText = (value: unknown): string | undefined => typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
    const name = asText(item.name || item.localName || identity.name || item.deviceName);
    if (!name) { skipped++; continue; }
    const beacon: BeaconDetails = {
      format: asText(item.beacon?.format || item.format || item.decoded?.format || item.decodedBeaconFields?.format),
      fingerprint: asText(item.fingerprint || identity.fingerprint || item.beacon?.fingerprint),
      deviceId: asText(item.deviceId || identity.deviceId || item.mac || item.beacon?.deviceId),
      status: asText(item.status || identity.status || item.beacon?.status),
      txPower: numberIn(item.txPower ?? signal.txPower ?? item.beacon?.txPower, -128, 127) ?? undefined,
      firstSeen: asText(item.firstSeen || identity.firstSeen || item.beacon?.firstSeen),
      lastSeen: asText(item.lastSeen || identity.lastSeen || item.beacon?.lastSeen),
      manufacturer: asText(item.beacon?.manufacturer || item.manufacturer),
      companyId: asText(item.beacon?.companyId || item.companyId),
      serviceUuid: asText(item.beacon?.serviceUuid || item.serviceUuid),
      frameType: asText(item.beacon?.frameType || item.frameType),
      note: asText(item.beacon?.note || item.note),
      rawData: rawHex(item.beacon?.rawData || item.rawData) || undefined,
      dataKind: ['service', 'manufacturer'].includes(item.beacon?.dataKind) ? item.beacon.dataKind : undefined,
    };
    if (item.beacon?.decodedFields && typeof item.beacon.decodedFields === 'object') {
      beacon.decodedFields = Object.fromEntries(Object.entries(item.beacon.decodedFields).flatMap(([key, value]) => asText(value) !== undefined ? [[key, String(value)]] : []));
    }
    for (const [field, kind] of [['manufacturerData', 'manufacturer'], ['serviceData', 'service']] as const) {
      if (item[field] && typeof item[field] === 'object') {
        const [key, value] = Object.entries(item[field])[0] || [];
        if (key) {
          beacon.dataKind = kind;
          beacon.rawData = rawHex(value);
          if (kind === 'manufacturer') beacon.companyId = key;
          else beacon.serviceUuid = key;
        }
      }
    }
    const base: Omit<Observation, 'id'> = {
      name: String(name),
      distance: distanceInMeters(item.dist ?? item.distance ?? item.distanceEstimate ?? signal.distance ?? signal.dist),
      rssi: numberIn(item.rssi ?? item.rssiSmoothed ?? signal.rssi ?? signal.rssiSmoothed, -127, 20),
      bearing: numberIn(item.bearing ?? signal.bearing, 0, 360),
      timestamp: timestampOf(item.timestamp || item.lastSeen || identity.lastSeen),
      lat: numberIn(item.lat ?? item.latitude ?? item.location?.lat, -90, 90),
      lon: numberIn(item.lon ?? item.lng ?? item.longitude ?? item.location?.lon, -180, 180),
      beacon: Object.values(beacon).some((v) => v !== undefined) ? decodeBeacon(beacon) : undefined,
    };
    records.push({ ...base, id: observationId(base) });
  }
  return finishParsing(records, skipped);
}

function parseDeviceText(text: string): ParseResult {
  const name = text.match(/(?:Person|BLE|SVC|MFR)-[A-Za-z0-9]+/)?.[0];
  if (!name) return finishParsing([], 1);
  const read = (pattern: RegExp) => text.match(pattern)?.[1]?.trim();
  const distanceText = read(/Distance\s*est\.?\s*[:\s]*([\d.]+\s*c?m)/i);
  const raw = read(/(?:MANUFACTURER|SERVICE)\s+DATA\s*\(RAW\)[\s\S]*?\n(?:[^\n]*\n)?\s*((?:[a-f\d]{2}[ \n]+){3,}[a-f\d]{2})/i);
  const beacon: BeaconDetails = {
    format: read(/Format\s+([\w-]+)/i) || 'Generic',
    fingerprint: read(/Fingerprint\s+([\da-f]+)/i),
    deviceId: read(/Device\s*ID\s*\/\s*MAC\s+([^\n]+)/i),
    status: read(/Status\s+(NEW|KNOWN)/i),
    firstSeen: read(/First\s*seen\s+([^\n]+)/i),
    lastSeen: read(/Last\s*seen\s+([^\n]+)/i),
    txPower: numberIn(read(/TX\s*power\s+(-?\d+)/i), -128, 127) ?? undefined,
    rawData: raw ? rawHex(raw) : undefined,
    dataKind: /MANUFACTURER\s+DATA/i.test(text) ? 'manufacturer' : 'service',
    companyId: read(/\(0x([\da-f]{4})\)/i),
    serviceUuid: read(/([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})/i),
    frameType: read(/frameType\s+(0x[\da-f]+)/i),
  };
  const distance = distanceInMeters(distanceText);
  const base = {
    name, distance,
    rssi: numberIn(read(/RSSI\s*(?:\(smoothed\))?\s+(-?\d+(?:\.\d+)?)/i), -127, 20),
    bearing: numberIn(read(/Bearing\s+(?:[NSEW]+\s*)?([\d.]+)/i), 0, 360),
    timestamp: null, lat: null, lon: null, beacon: decodeBeacon(beacon),
  };
  return finishParsing([{ ...base, id: observationId(base) }], 0);
}

function parseRadarText(text: string): ParseResult {
  const records: Observation[] = [];
  const rows = /((?:Person|BLE|SVC|MFR)-[a-z\d]+|[a-f\d]{8,}(?:\.{1,3}|\u2026)?)\s+(-?\d+(?:\.\d+)?)\s*dBm\s+(\d+(?:\.\d+)?)\s*(cm|m)\s+(?:[NSEW]{1,3}\s*)?(\d+(?:\.\d+)?)\s*(?:\u00b0|deg)?/gi;
  for (const match of text.matchAll(rows)) {
    const base = {
      name: match[1],
      rssi: numberIn(match[2], -127, 20),
      distance: distanceInMeters(`${match[3]}${match[4]}`),
      bearing: numberIn(match[5], 0, 360),
      timestamp: null, lat: null, lon: null,
    };
    records.push({ ...base, id: observationId(base) });
  }
  const result = finishParsing(records, 0);
  if (records.length) result.warnings.push('Read from a radar device list. Truncated broadcast names are preserved; capture time and location are unknown.');
  return result;
}

function finishParsing(records: Observation[], skipped: number): ParseResult {
  const unique = deduplicate(records);
  const duplicates = records.length - unique.length;
  const warnings: string[] = [];
  if (duplicates) warnings.push(`${duplicates} exact duplicate observation${duplicates === 1 ? '' : 's'} removed.`);
  if (skipped) warnings.push(`${skipped} unrecognized or incomplete row${skipped === 1 ? '' : 's'} skipped.`);
  if (unique.some((r) => !r.timestamp)) warnings.push('Some observations have no full date. No date has been inferred.');
  if (unique.some((r) => r.rssi === null || r.distance === null)) warnings.push('Missing or invalid signal measurements are kept as unknown, not estimated.');
  return { records: unique, warnings, skipped, duplicates };
}

export function parseInput(text: string): ParseResult {
  const trimmed = text.trim();
  if (!trimmed) return finishParsing([], 0);
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseJson(trimmed);
  if (/IDENTITY/i.test(trimmed) && /RSSI/i.test(trimmed) && !/name,dist/i.test(trimmed)) return parseDeviceText(trimmed);
  if (/dBm/i.test(trimmed)) {
    const radar = parseRadarText(trimmed);
    if (radar.records.length) return radar;
  }
  return parseCsv(trimmed);
}

export function toCsv(records: Observation[]): string {
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    // Prevent formula evaluation when an exported device name is opened in a spreadsheet.
    const safe = typeof value === 'string' && /^[=+@\t\r-]/.test(text) ? `'${text}` : text;
    return /[,"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return ['name,dist,rssi,bearing,timestamp,lat,lon', ...records.map((r) => [r.name, r.distance, r.rssi, r.bearing, r.timestamp, r.lat, r.lon].map(escape).join(','))].join('\n');
}

export function downloadFile(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}