import { Capacitor } from '@capacitor/core';
import { decodeBeacon, hash, type Observation } from './data';
import { pathLossDistance as calcPathLoss, type Environment } from './ranging';

// ---------------------------------------------------------------------------
// Platform detection
// ---------------------------------------------------------------------------

export type NativePlatform = 'web' | 'android' | 'windows-exe' | 'capacitor-ios';

export function getPlatform(): NativePlatform {
  try {
    // Electron / Windows EXE exposes window.pointNative
    if ((window as unknown as { pointNative?: { platform: string } }).pointNative?.platform === 'windows') {
      return 'windows-exe';
    }
    if (Capacitor.isNativePlatform()) {
      const p = Capacitor.getPlatform();
      if (p === 'android') return 'android';
      if (p === 'ios') return 'capacitor-ios';
      return 'android';
    }
  } catch {
    /* ignore */
  }
  return 'web';
}

export function isNative(): boolean {
  return getPlatform() !== 'web';
}

export function platformLabel(): string {
  switch (getPlatform()) {
    case 'android':
      return 'Android APK · native BLE stack';
    case 'windows-exe':
      return 'Windows EXE · native BLE stack';
    case 'capacitor-ios':
      return 'iOS shell · native BLE stack';
    default:
      return 'Web · browser Web Bluetooth';
  }
}

// ---------------------------------------------------------------------------
// Capability matrix (drives the Downloads / comparison UI)
// ---------------------------------------------------------------------------

export interface CapabilityRow {
  capability: string;
  web: string;
  android: string;
  windows: string;
  rich: boolean; // true = native meaningfully richer
}

export const SENSOR_MATRIX: CapabilityRow[] = [
  { capability: 'Passive BLE scan (no tap-per-device)', web: 'Chrome-only, experimental flag', android: 'Unfiltered, always on', windows: 'Full scan, no flag', rich: true },
  { capability: 'Advertisement rate', web: 'Throttled (~1 / device / few sec)', android: 'Every packet, ~10 Hz each', windows: 'Every packet', rich: true },
  { capability: 'MAC address', web: 'Hidden (opaque ID only)', android: 'Real MAC / stable RPA', windows: 'Real MAC where exposed', rich: true },
  { capability: 'All manufacturer data blocks', web: 'Filtered to allowed UUIDs', android: 'Every company ID + bytes', windows: 'Every company ID + bytes', rich: true },
  { capability: 'All service data blocks', web: 'Filtered subset', android: 'Complete map', windows: 'Complete map', rich: true },
  { capability: 'TX power @ 1 m / 0 m', web: 'Often missing', android: 'From AD packet when present', windows: 'From AD packet when present', rich: true },
  { capability: 'Connectable / scannable flags', web: 'No', android: 'Yes', windows: 'Yes', rich: true },
  { capability: 'PHY (1M / 2M / Coded)', web: 'No', android: 'Yes (BLE 5)', windows: 'Yes where adapter supports', rich: true },
  { capability: 'Appearance + full service UUID list', web: 'Partial', android: 'Full AD structure', windows: 'Full AD structure', rich: true },
  { capability: 'Background scanning', web: 'No — tab must be visible', android: 'Yes, foreground service', windows: 'Yes, tray + service mode', rich: true },
  { capability: 'Classic Bluetooth inquiry', web: 'No', android: 'Yes (paired + nearby)', windows: 'Yes (paired + nearby)', rich: true },
  { capability: 'GPS (high accuracy, altitude, speed)', web: 'Coarse, prompt-gated', android: 'Fused, continuous, ±3 m', windows: 'Where sensor exists', rich: true },
  { capability: 'Compass / magnetometer heading', web: 'No (iOS only, gated)', android: 'Yes — true bearing fusion', windows: 'USB/GPS heading where present', rich: true },
  { capability: 'HTTPS requirement', web: 'Mandatory', android: 'None — file:// + native', windows: 'None — local app', rich: true },
  { capability: 'iOS Safari support', web: 'No BLE at all', android: 'N/A (Android build)', windows: 'N/A', rich: false },
];

// ---------------------------------------------------------------------------
// Native BLE scan (Capacitor + Electron). Falls back to Web Bluetooth.
// ---------------------------------------------------------------------------

export interface NativeScanLocation {
  lat: number | null;
  lon: number | null;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
}

export async function readNativeLocation(): Promise<NativeScanLocation> {
  const fallback = { lat: null as number | null, lon: null as number | null, accuracy: null as number | null, altitude: null as number | null, speed: null as number | null, heading: null as number | null };
  // Electron preload bridge
  const bridge = (window as unknown as { pointNative?: { getLocation?: () => Promise<NativeScanLocation> } }).pointNative;
  if (bridge?.getLocation) {
    try {
      return await bridge.getLocation();
    } catch {
      /* fall through */
    }
  }
  if (getPlatform() === 'android' || getPlatform() === 'capacitor-ios') {
    try {
      const { Geolocation } = await import('@capacitor/geolocation');
      const perm = await Geolocation.checkPermissions().catch(() => ({ location: 'denied' as const }));
      if (perm.location !== 'granted') {
        const req = await Geolocation.requestPermissions().catch(() => null);
        if (!req || req.location !== 'granted') return fallback;
      }
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 });
      return {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        altitude: pos.coords.altitude ?? null,
        speed: pos.coords.speed ?? null,
        heading: pos.coords.heading ?? null,
      };
    } catch {
      return fallback;
    }
  }
  // Web fallback
  if (!navigator.geolocation) return fallback;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null, altitude: p.coords.altitude ?? null, speed: p.coords.speed ?? null, heading: p.coords.heading ?? null }),
      () => resolve(fallback),
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 15000 },
    );
  });
}

function bytesToHex(u8: Uint8Array | number[] | undefined): string {
  if (!u8 || u8.length === 0) return '';
  const arr = u8 instanceof Uint8Array ? Array.from(u8) : u8;
  return arr.map((b) => b.toString(16).padStart(2, '0')).join(' ');
}

function base64ToHex(b64?: string): string {
  if (!b64) return '';
  try {
    const bin = atob(b64);
    const out: string[] = [];
    for (let i = 0; i < bin.length; i++) out.push(bin.charCodeAt(i).toString(16).padStart(2, '0'));
    return out.join(' ');
  } catch {
    return '';
  }
}

// Capacitor-community bluetooth-le result shape (kept loose for version tolerance)
interface NativeAdv {
  device?: { deviceId?: string; name?: string };
  deviceId?: string;
  name?: string;
  localName?: string;
  rssi?: number;
  txPower?: number;
  manufacturerData?: Record<string, string | Uint8Array | number[]>;
  serviceData?: Record<string, string | Uint8Array | number[]>;
  uuids?: string[];
  serviceUuids?: string[];
}

function normalizeBytes(value: string | Uint8Array | number[] | unknown): string {
  if (typeof value === 'string') {
    // Could be base64 (Capacitor) or hex already
    if (/^[0-9a-f\s:-]+$/i.test(value) && value.replace(/[\s:-]/g, '').length % 2 === 0 && value.replace(/[\s:-]/g, '').length >= 4) {
      return value.toLowerCase().replace(/[:-]/g, ' ').replace(/\s+/g, ' ').trim();
    }
    const hex = base64ToHex(value);
    if (hex) return hex;
    return '';
  }
  if (value instanceof Uint8Array) return bytesToHex(value);
  if (Array.isArray(value)) return bytesToHex(value as number[]);
  return '';
}

export function nativeAdvToObservation(
  adv: NativeAdv,
  environment: Environment,
  location: NativeScanLocation,
  compassHeading: number | null,
  platform: 'android' | 'windows',
): Observation {
  const deviceId = adv.device?.deviceId || adv.deviceId || `native-${hash(JSON.stringify([adv.name, adv.localName, adv.rssi, Date.now()]))}`;
  const advertised = (adv.name || adv.localName || adv.device?.name || '').trim();
  const short = deviceId.replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase() || hash(deviceId).slice(0, 4).toUpperCase();
  const name = advertised ? `${advertised.slice(0, 24)}-${short}` : `BLE-${short}`;
  const rssi = typeof adv.rssi === 'number' && adv.rssi >= -127 && adv.rssi <= 20 ? Math.round(adv.rssi) : null;
  const txRaw = typeof adv.txPower === 'number' ? Math.round(adv.txPower) : undefined;

  const allMfr: Record<string, string> = {};
  for (const [k, v] of Object.entries(adv.manufacturerData ?? {})) {
    const num = Number(k);
    const key = Number.isFinite(num) ? `0x${num.toString(16).padStart(4, '0')}` : k;
    const hex = normalizeBytes(v as never);
    if (hex) allMfr[key] = hex;
  }
  const allSvc: Record<string, string> = {};
  for (const [k, v] of Object.entries(adv.serviceData ?? {})) {
    const hex = normalizeBytes(v as never);
    if (hex) allSvc[k] = hex;
  }
  const uuids = [...new Set([...(adv.uuids ?? []), ...(adv.serviceUuids ?? [])])];
  const firstMfr = Object.entries(allMfr)[0];
  const firstSvc = Object.entries(allSvc)[0];
  // Prefer Apple/iBeacon manufacturer, else Eddystone service, else first available
  const appleKey = Object.keys(allMfr).find((k) => k.toLowerCase() === '0x004c');
  const eddKey = Object.keys(allSvc).find((k) => k.toLowerCase().includes('feaa'));
  const primaryKind = appleKey ? 'manufacturer' : eddKey ? 'service' : firstMfr ? 'manufacturer' : firstSvc ? 'service' : undefined;
  const primaryHex = appleKey ? allMfr[appleKey] : eddKey ? allSvc[eddKey] : firstMfr ? firstMfr[1] : firstSvc ? firstSvc[1] : undefined;

  const now = new Date().toISOString();
  const beacon = decodeBeacon({
    fingerprint: hash(deviceId + Object.values(allMfr).join('') + Object.values(allSvc).join('')),
    deviceId,
    txPower: txRaw,
    dataKind: primaryKind,
    companyId: appleKey ?? firstMfr?.[0],
    serviceUuid: eddKey ?? firstSvc?.[0] ?? uuids[0],
    rawData: primaryHex,
    macAddress: /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/i.test(deviceId) ? deviceId.toUpperCase() : undefined,
    isConnectable: true,
    allManufacturerData: Object.keys(allMfr).length ? allMfr : undefined,
    allServiceData: Object.keys(allSvc).length ? allSvc : undefined,
    serviceUuids: uuids.length ? uuids : undefined,
    nativeSource: platform,
  });

  const tx = beacon.txPower ?? txRaw ?? null;
  const n = environment === 'open' ? 2 : environment === 'dense' ? 3.5 : 2.7;
  const distance = rssi === null ? null : calcPathLoss(rssi, tx, n, beacon.format).distance;

  const macLike = /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/i.test(deviceId) ? deviceId.toUpperCase() : null;

  return {
    id: `${deviceId}`,
    name,
    distance,
    rssi,
    bearing: compassHeading,
    timestamp: now,
    lat: location.lat,
    lon: location.lon,
    scannerAccuracy: location.accuracy,
    scannerAltitude: location.altitude,
    scannerSpeed: location.speed,
    scannerHeading: location.heading,
    compassHeading,
    macAddress: macLike,
    platform,
    beacon: Object.values(beacon).some((v) => v !== undefined) ? beacon : undefined,
  };
}

/** Start a native BLE scan. Returns a stop function. Throws with a friendly message on failure. */
export async function startNativeScan(
  onAdvertisement: (record: Observation) => void,
  environment: Environment,
  location: NativeScanLocation,
  compassHeading: number | null,
): Promise<() => void> {
  const platform = getPlatform();
  if (platform === 'android' || platform === 'capacitor-ios') {
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    try {
      await BleClient.initialize({ androidNeverForLocation: false });
      await BleClient.requestLEScan(
        { allowDuplicates: true },
        (result) => {
          try {
            onAdvertisement(nativeAdvToObservation(result as unknown as NativeAdv, environment, location, compassHeading, 'android'));
          } catch {
            /* skip malformed packet */
          }
        },
      );
    } catch (e) {
      throw new Error(e instanceof Error ? `Native BLE failed: ${e.message}. Grant Nearby devices + Location permission.` : 'Native BLE failed to start.');
    }
    return () => {
      BleClient.stopLEScan().catch(() => undefined);
    };
  }
  if (platform === 'windows-exe') {
    // Windows EXE v1 uses Chromium Web Bluetooth inside Electron (no HTTPS needed,
    // device chooser auto-handled in main.cjs). The caller falls through to the web
    // scan path; we only provide the native tagging helpers here.
    throw new Error('USE_WEB_BLUETOOTH_IN_EXE');
  }
  throw new Error('Not running as a native build.');
}

/** Best-effort compass heading (Android native → web DeviceOrientation → null). */
export async function readCompassHeading(): Promise<number | null> {
  const bridge = (window as unknown as { pointNative?: { getHeading?: () => Promise<number | null> } }).pointNative;
  if (bridge?.getHeading) {
    try {
      const h = await bridge.getHeading();
      if (typeof h === 'number' && Number.isFinite(h)) return (h + 360) % 360;
    } catch {
      /* ignore */
    }
  }
  // Capacitor motion plugin is optional; DeviceOrientation fallback:
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: number | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('deviceorientationabsolute', handler as EventListener);
      window.removeEventListener('deviceorientation', handler as EventListener);
      resolve(v);
    };
    const handler = (e: DeviceOrientationEvent & { webkitCompassHeading?: number }) => {
      if (typeof e.webkitCompassHeading === 'number') finish((e.webkitCompassHeading + 360) % 360);
      else if (e.alpha !== null && e.absolute !== false) finish((360 - e.alpha) % 360);
    };
    window.addEventListener('deviceorientationabsolute', handler as EventListener);
    window.addEventListener('deviceorientation', handler as EventListener);
    setTimeout(() => finish(null), 1200);
  });
}
