import { deviceKind, hash, type Device, type DeviceKind, type Observation } from './data';
import { estimateRange, type Environment } from './ranging';

export interface TrackedDevice extends Device {
  identityKey: string;
  aliases: string[];
  identitySources: string[];
  identityConfidence: 'high' | 'medium' | 'low';
  estimatedDistance: number | null;
  estimatedBearing: number | null;
  rangingMethod: string;
  rangingNote: string;
  appearances: number;
}

interface Token { key: string; weight: 'high' | 'medium' | 'low'; label: string }

const ROTATING = /^(Person|BLE|SVC|MFR)-[A-F0-9]{3,}$/i;

function payloadHash(hex?: string): string | null {
  if (!hex) return null;
  const clean = hex.replace(/\s+/g, '').toLowerCase();
  return clean.length >= 8 ? hash(clean) : null;
}

/** Stable BLE identifiers only. Rotating Person-/BLE- names are never treated as unique IDs. */
export function identityTokens(record: Observation): Token[] {
  const tokens: Token[] = [];
  const beacon = record.beacon;
  const fields = beacon?.decodedFields || {};
  const mac = record.macAddress || beacon?.macAddress;
  if (mac && /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/i.test(mac)) tokens.push({ key: `mac:${mac.toUpperCase()}`, weight: 'high', label: 'Native MAC address' });
  if (fields.UUID && fields.Major && fields.Minor) tokens.push({ key: `ibeacon:${fields.UUID}:${fields.Major}:${fields.Minor}`, weight: 'high', label: 'iBeacon UUID + major/minor' });
  if (fields.Namespace && fields.Instance) tokens.push({ key: `uid:${fields.Namespace}:${fields.Instance}`, weight: 'high', label: 'Eddystone UID' });
  if (fields['Ephemeral ID']) tokens.push({ key: `eid:${fields['Ephemeral ID']}`, weight: 'medium', label: 'Eddystone EID (rotates)' });
  if (beacon?.fingerprint) tokens.push({ key: `fp:${beacon.fingerprint.toLowerCase()}`, weight: 'high', label: 'Source fingerprint' });
  if (beacon?.deviceId && beacon.deviceId.length >= 8) tokens.push({ key: `did:${beacon.deviceId}`, weight: 'high', label: 'Device identifier' });
  const mfr = payloadHash(beacon?.rawData);
  if (beacon?.dataKind === 'manufacturer' && beacon.companyId && mfr) tokens.push({ key: `mfr:${beacon.companyId}:${mfr}`, weight: 'high', label: 'Manufacturer payload' });
  if (beacon?.dataKind === 'service' && beacon.serviceUuid && mfr && !/feaa/i.test(beacon.serviceUuid)) tokens.push({ key: `svc:${beacon.serviceUuid}:${mfr}`, weight: 'high', label: 'Service payload' });
  if (beacon?.companyId && beacon.rawData) {
    const prefix = beacon.rawData.split(/\s+/).slice(0, 4).join('');
    if (prefix.length >= 6) tokens.push({ key: `mfrp:${beacon.companyId}:${prefix}`, weight: 'medium', label: 'Manufacturer prefix' });
  }
  // Native: every manufacturer + service block is an independent high-weight token
  if (beacon?.allManufacturerData) {
    for (const [company, hex] of Object.entries(beacon.allManufacturerData)) {
      const h = payloadHash(hex);
      if (h) tokens.push({ key: `mfr:${company}:${h}`, weight: 'high', label: `Native manufacturer ${company}` });
    }
  }
  if (beacon?.allServiceData) {
    for (const [uuid, hex] of Object.entries(beacon.allServiceData)) {
      const h = payloadHash(hex);
      if (h && !/feaa/i.test(uuid)) tokens.push({ key: `svc:${uuid}:${h}`, weight: 'high', label: `Native service ${uuid.slice(0, 8)}` });
    }
  }
  if (!ROTATING.test(record.name) && record.name.length >= 4) tokens.push({ key: `name:${record.name.toLowerCase()}`, weight: 'medium', label: 'Stable broadcast name' });
  else tokens.push({ key: `label:${record.name.toLowerCase()}`, weight: 'low', label: 'Rotating broadcast label' });
  return tokens;
}

class UnionFind {
  parent = new Map<string, string>();
  find(id: string): string {
    if (!this.parent.has(id)) this.parent.set(id, id);
    const parent = this.parent.get(id)!;
    if (parent !== id) this.parent.set(id, this.find(parent));
    return this.parent.get(id)!;
  }
  union(a: string, b: string) {
    const pa = this.find(a), pb = this.find(b);
    if (pa !== pb) this.parent.set(pa, pb);
  }
}

export function trackDevices(records: Observation[], environment: Environment = 'indoor'): TrackedDevice[] {
  const sets = new UnionFind();
  const tokenOwner = new Map<string, string>();
  records.forEach((record, index) => {
    const node = `n${index}`;
    sets.find(node);
    for (const token of identityTokens(record)) {
      if (token.weight === 'low') continue;
      const owner = tokenOwner.get(token.key);
      if (owner) sets.union(owner, node);
      else tokenOwner.set(token.key, node);
    }
  });

  const clusters = new Map<string, Observation[]>();
  records.forEach((record, index) => {
    const root = sets.find(`n${index}`);
    const list = clusters.get(root) || [];
    list.push(record);
    clusters.set(root, list);
  });

  return [...clusters.values()].map((observations) => {
    const sorted = [...observations].sort((a, b) => (b.timestamp ? Date.parse(b.timestamp) : 0) - (a.timestamp ? Date.parse(a.timestamp) : 0));
    const names = [...new Set(sorted.map((r) => r.name))];
    const primary = names.find((name) => !ROTATING.test(name)) || names.sort((a, b) => sorted.filter((r) => r.name === b).length - sorted.filter((r) => r.name === a).length)[0];
    const tokens = sorted.flatMap(identityTokens);
    const sources = [...new Set(tokens.filter((t) => t.weight !== 'low').map((t) => t.label))];
    const identityConfidence: TrackedDevice['identityConfidence'] = tokens.some((t) => t.weight === 'high') ? 'high' : sources.length ? 'medium' : 'low';
    const range = estimateRange(sorted, environment);
    const rssis = sorted.flatMap((r) => r.rssi === null ? [] : [r.rssi]);
    const reported = sorted.flatMap((r) => r.distance === null ? [] : [r.distance]);
    const kinds = names.map(deviceKind);
    const kind: DeviceKind = kinds.includes('Named device') ? 'Named device' : kinds.includes('BLE') ? 'BLE' : kinds.includes('Service') ? 'Service' : kinds.includes('Manufacturer') ? 'Manufacturer' : 'Unclassified';
    const identityKey = hash(tokens.filter((t) => t.weight !== 'low').map((t) => t.key).sort().join('|') || primary);
    return {
      name: primary,
      kind,
      records: sorted,
      latest: {
        ...sorted[0],
        distance: range.distance ?? sorted[0].distance,
        bearing: range.bearing ?? sorted[0].bearing,
        rssi: range.rssiSmoothed ?? sorted[0].rssi,
      },
      closest: range.distance ?? (reported.length ? Math.min(...reported) : null),
      averageRssi: rssis.length ? rssis.reduce((a, b) => a + b, 0) / rssis.length : null,
      identityKey,
      aliases: names,
      identitySources: sources.length ? sources : ['Broadcast name only'],
      identityConfidence,
      estimatedDistance: range.distance,
      estimatedBearing: range.bearing,
      rangingMethod: range.method,
      rangingNote: range.note,
      appearances: sorted.length,
    };
  }).sort((a, b) => b.appearances - a.appearances);
}

export function identitySummary(devices: TrackedDevice[]) {
  const merged = devices.filter((d) => d.aliases.length > 1);
  const repeats = devices.filter((d) => d.appearances > 1);
  return {
    unique: devices.length,
    repeats: repeats.length,
    merged: merged.length,
    highConfidence: devices.filter((d) => d.identityConfidence === 'high').length,
  };
}
