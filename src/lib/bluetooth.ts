import { decodeBeacon, hash, type Observation } from './data';
import { pathLossDistance, type Environment } from './ranging';
import { getPlatform, readCompassHeading, readNativeLocation, startNativeScan } from './native';

interface AdvertisementEvent extends Event {
  device: { id: string; name?: string };
  name?: string;
  rssi?: number;
  txPower?: number;
  manufacturerData?: Map<number, DataView>;
  serviceData?: Map<string, DataView>;
}

interface BluetoothScanner {
  requestLEScan?: (options: { acceptAllAdvertisements: boolean; keepRepeatedDevices: boolean }) => Promise<{ stop: () => void }>;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  removeEventListener: (type: string, listener: (event: Event) => void) => void;
}

function bluetooth(): BluetoothScanner | undefined {
  return (navigator as Navigator & { bluetooth?: BluetoothScanner }).bluetooth;
}

function bytesFrom(view: DataView): number[] {
  return Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
}

function toHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

export function scanEngine(): 'native-android' | 'web' | 'web-in-exe' {
  const p = getPlatform();
  if (p === 'android' || p === 'capacitor-ios') return 'native-android';
  if (p === 'windows-exe') return 'web-in-exe';
  return 'web';
}

export function canScanBluetooth(): boolean {
  if (scanEngine() === 'native-android') return true;
  if (scanEngine() === 'web-in-exe') return true; // Electron main handles chooser + permissions
  return Boolean(window.isSecureContext && bluetooth()?.requestLEScan);
}

export function scanSupportMessage(): string {
  if (scanEngine() !== 'web') return '';
  if (!window.isSecureContext) return 'Live scanning needs HTTPS or localhost — or install the POINT APK / EXE for native scanning with no HTTPS requirement.';
  if (!bluetooth()) return 'This browser does not expose Web Bluetooth. Use Chrome/Edge on desktop/Android — or install the POINT APK / EXE.';
  if (!bluetooth()?.requestLEScan) return 'Passive advertisement scanning is not enabled. In Chrome, turn on chrome://flags/#enable-experimental-web-platform-features — or install the POINT APK / EXE for one-tap native scanning.';
  return '';
}

export function observationFromAdvertisement(event: AdvertisementEvent, environment: Environment, location: { lat: number | null; lon: number | null }): Observation {
  const manufacturerData: Record<string, number[]> = {};
  const serviceData: Record<string, number[]> = {};
  event.manufacturerData?.forEach((view, company) => {
    manufacturerData[`0x${company.toString(16).padStart(4, '0')}`] = bytesFrom(view);
  });
  event.serviceData?.forEach((view, uuid) => {
    serviceData[uuid] = bytesFrom(view);
  });
  const id = event.device.id || `ble-${hash(event.name || String(event.rssi))}`;
  const payloads = [
    ...Object.entries(manufacturerData).map(([key, data]) => ({ kind: 'manufacturer' as const, key, hex: toHex(data) })),
    ...Object.entries(serviceData).map(([key, data]) => ({ kind: 'service' as const, key, hex: toHex(data) })),
  ];
  const beacon = decodeBeacon({
    fingerprint: hash(id + payloads.map((p) => p.hex).join('')),
    deviceId: event.device.id,
    txPower: event.txPower,
    dataKind: payloads[0]?.kind,
    companyId: payloads.find((p) => p.kind === 'manufacturer')?.key,
    serviceUuid: payloads.find((p) => p.kind === 'service')?.key,
    rawData: payloads[0]?.hex,
  });
  if (payloads[0]) {
    beacon.dataKind = payloads[0].kind;
    beacon.rawData = payloads[0].hex;
  }
  const rssi = typeof event.rssi === 'number' && event.rssi >= -127 && event.rssi <= 20 ? event.rssi : null;
  const tx = beacon.txPower ?? (typeof event.txPower === 'number' ? event.txPower : null);
  const distance = rssi === null ? null : pathLossDistance(rssi, tx, environment === 'open' ? 2 : environment === 'dense' ? 3.5 : 2.7, beacon.format).distance;
  const now = new Date().toISOString();
  const name = event.name || event.device.name || `BLE-${id.replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase() || hash(id).slice(0, 4).toUpperCase()}`;
  return {
    id,
    name,
    distance,
    rssi,
    bearing: null,
    timestamp: now,
    lat: location.lat,
    lon: location.lon,
    beacon: Object.values(beacon).some((value) => value !== undefined) ? beacon : undefined,
  };
}

export async function startBluetoothScan(onAdvertisement: (record: Observation) => void, environment: Environment, location: { lat: number | null; lon: number | null }): Promise<() => void> {
  // Android APK bypasses Web Bluetooth entirely — richer, unthrottled, no HTTPS needed.
  if (scanEngine() === 'native-android') {
    const [nativeLoc, heading] = await Promise.all([readNativeLocation(), readCompassHeading()]);
    const loc = {
      lat: nativeLoc.lat ?? location.lat,
      lon: nativeLoc.lon ?? location.lon,
      accuracy: nativeLoc.accuracy,
      altitude: nativeLoc.altitude,
      speed: nativeLoc.speed,
      heading: nativeLoc.heading,
    };
    return startNativeScan(onAdvertisement, environment, loc, heading);
  }
  const isExe = scanEngine() === 'web-in-exe';
  const api = bluetooth();
  if (!window.isSecureContext && !isExe) throw new Error('Live scanning needs a secure HTTPS connection or localhost.');
  if (!api?.requestLEScan) throw new Error(scanSupportMessage() || 'Passive BLE scanning is not available.');
  let scan: { stop: () => void };
  try {
    scan = await api.requestLEScan({ acceptAllAdvertisements: true, keepRepeatedDevices: true });
  } catch (error) {
    if (error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)) throw new Error('Bluetooth permission was not granted. Allow scanning in the browser prompt.');
    if (error instanceof DOMException && error.name === 'NotFoundError') throw new Error('No Bluetooth adapter was found, or the permission dialog was canceled.');
    throw error instanceof Error ? error : new Error('The Bluetooth scan could not start.');
  }
  const listener = (event: Event) => {
    const obs = observationFromAdvertisement(event as AdvertisementEvent, environment, location);
    if (isExe) {
      obs.platform = 'windows';
      if (obs.beacon) obs.beacon.nativeSource = 'windows';
    } else {
      obs.platform = 'web';
    }
    onAdvertisement(obs);
  };
  api.addEventListener('advertisementreceived', listener);
  return () => {
    api.removeEventListener('advertisementreceived', listener);
    try { scan.stop(); } catch { /* Scan may already have been stopped by the browser. */ }
  };
}

export function readScannerLocation(): Promise<{ lat: number | null; lon: number | null }> {
  if (!navigator.geolocation) return Promise.resolve({ lat: null, lon: null });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
      () => resolve({ lat: null, lon: null }),
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 15000 },
    );
  });
}
