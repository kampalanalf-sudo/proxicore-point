import type { Observation } from './data';

export type Environment = 'open' | 'indoor' | 'dense';

export const PATH_LOSS: Record<Environment, number> = {
  open: 2.0,
  indoor: 2.7,
  dense: 3.5,
};

export interface RangeEstimate {
  distance: number | null;
  bearing: number | null;
  rssiSmoothed: number | null;
  method: string;
  note: string;
  confidence: 'high' | 'medium' | 'low';
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function ema(values: number[], alpha = 0.35): number {
  return values.reduce((prev, value) => prev * (1 - alpha) + value * alpha);
}

/** Circular mean of degrees, ignoring nulls. */
export function circularMean(bearings: number[]): number | null {
  if (!bearings.length) return null;
  const y = bearings.reduce((sum, deg) => sum + Math.sin(deg * Math.PI / 180), 0);
  const x = bearings.reduce((sum, deg) => sum + Math.cos(deg * Math.PI / 180), 0);
  if (x === 0 && y === 0) return null;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

/**
 * Log-distance path loss.
 * iBeacon measuredPower is RSSI at 1 m. Eddystone ranging data is Tx at 0 m
 * (about 41 dB above the 1 m RSSI). Ordinary BLE without calibration uses -59 dBm at 1 m.
 */
export function pathLossDistance(rssi: number, txPower: number | null | undefined, n: number, format?: string): { distance: number; method: string } {
  const eddystone = /eddystone/i.test(format || '');
  const calibrated = txPower !== null && txPower !== undefined && txPower !== -128 && txPower >= -100 && txPower <= 20;
  const rssiAt1m = calibrated ? (eddystone ? txPower - 41 : txPower) : -59;
  const exponent = Math.max(1.6, Math.min(4.5, n));
  const ratio = (rssiAt1m - rssi) / (10 * exponent);
  const distance = Math.min(250, Math.max(0.15, 10 ** ratio));
  const method = calibrated
    ? (eddystone ? 'Eddystone 0 m Tx + log-distance (n=' + exponent.toFixed(1) + ')' : 'iBeacon 1 m RSSI + log-distance (n=' + exponent.toFixed(1) + ')')
    : 'Default -59 dBm @ 1 m + log-distance (n=' + exponent.toFixed(1) + ')';
  return { distance, method };
}

export function estimateRange(records: Observation[], environment: Environment = 'indoor'): RangeEstimate {
  const n = PATH_LOSS[environment];
  const rssis = records.map((r) => r.rssi).filter((v): v is number => v !== null);
  const reported = records.map((r) => r.distance).filter((v): v is number => v !== null);
  const bearings = records.map((r) => r.bearing).filter((v): v is number => v !== null);
  const tx = records.map((r) => r.beacon?.txPower).find((v) => v !== undefined && v !== -128);
  const format = records.find((r) => r.beacon?.format)?.beacon?.format;

  if (!rssis.length && !reported.length) {
    return { distance: null, bearing: circularMean(bearings), rssiSmoothed: null, method: 'No ranging inputs', note: 'No RSSI or reported distance is available.', confidence: 'low' };
  }

  const rssiSmoothed = rssis.length ? (rssis.length >= 4 ? median(rssis) : ema(rssis)) : null;
  let physics: number | null = null;
  let method = 'Reported distance only';
  if (rssiSmoothed !== null) {
    const estimate = pathLossDistance(rssiSmoothed, tx, n, format);
    physics = estimate.distance;
    method = estimate.method + (rssis.length >= 4 ? ', median RSSI' : ', EMA RSSI');
  }

  // Prefer physics when calibrated; otherwise blend with the source estimate if both exist.
  let distance = physics;
  if (physics !== null && reported.length && tx !== undefined) {
    distance = physics;
  } else if (physics !== null && reported.length) {
    const reportedMedian = median(reported);
    distance = physics * 0.55 + reportedMedian * 0.45;
    method += ' blended with source estimate';
  } else if (distance === null && reported.length) {
    distance = median(reported);
    method = 'Median of reported source distances';
  }

  const rssiSpread = rssis.length >= 2 ? Math.max(...rssis) - Math.min(...rssis) : 0;
  const confidence: RangeEstimate['confidence'] = tx !== undefined && rssiSpread < 8 && rssis.length >= 3
    ? 'high'
    : rssiSmoothed !== null && rssiSpread < 14
      ? 'medium'
      : 'low';

  const note = bearings.length
    ? 'Bearing is the circular mean of reported source headings. Standard BLE RSSI cannot measure angle of arrival without direction-finding hardware.'
    : 'No bearing was recorded. BLE advertisements do not include direction unless the scanner already estimated one.';

  return { distance, bearing: circularMean(bearings), rssiSmoothed, method, note, confidence };
}
