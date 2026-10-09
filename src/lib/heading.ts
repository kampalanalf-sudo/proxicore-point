// Scanner orientation capture.
//
// A phone heading is useful operator context, but it is never a BLE target bearing:
// ordinary BLE advertisements do not include angle-of-arrival data. On Android we
// read the rotation-vector sensor directly so Capacitor WebView orientation quirks
// cannot leave the heading stuck. Browsers retain the DeviceOrientation fallback.

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface NativeHeadingSample {
  heading?: number;
  accuracy?: number;
}

interface PointHeadingPlugin {
  start(): Promise<void>;
  stop(): Promise<void>;
  addListener(eventName: 'heading', listener: (sample: NativeHeadingSample) => void): Promise<PluginListenerHandle>;
}

const PointHeading = registerPlugin<PointHeadingPlugin>('PointHeading');

let heading: number | null = null;
let accuracy: string | null = null;
let started = false;
let nativeHandle: PluginListenerHandle | null = null;
let browserListening = false;

function norm(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function acceptHeading(value: unknown, source: string): void {
  if (typeof value !== 'number' || !isFinite(value)) return;
  heading = norm(value);
  accuracy = source;
}

function onAbs(e: Event): void {
  const ev = e as DeviceOrientationEvent;
  if (typeof ev.alpha === 'number' && !isNaN(ev.alpha)) acceptHeading(360 - ev.alpha, 'browser absolute');
}

function onRel(e: Event): void {
  const ev = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
  if (typeof ev.webkitCompassHeading === 'number' && !isNaN(ev.webkitCompassHeading)) {
    acceptHeading(ev.webkitCompassHeading, 'browser compass');
    return;
  }
  if (accuracy === null && ev.absolute && typeof ev.alpha === 'number' && !isNaN(ev.alpha)) {
    acceptHeading(360 - ev.alpha, 'browser absolute');
  }
}

function startBrowserWatch(): void {
  if (browserListening || typeof window === 'undefined') return;
  browserListening = true;
  window.addEventListener('deviceorientationabsolute', onAbs, true);
  window.addEventListener('deviceorientation', onRel, true);
}

/** Start a scanner-heading watch. This heading is not assigned to BLE targets. */
export async function startHeadingWatch(): Promise<void> {
  if (started || typeof window === 'undefined') return;
  started = true;

  // Android WebView's DeviceOrientation event is inconsistent across devices.
  // Prefer the native fused rotation-vector sensor in the APK.
  try {
    if (Capacitor.getPlatform() === 'android') {
      nativeHandle = await PointHeading.addListener('heading', (sample) => {
        acceptHeading(sample.heading, sample.accuracy === 3 ? 'native high' : 'native');
      });
      await PointHeading.start();
      return;
    }
  } catch {
    // The native companion is unavailable only in an older APK. Fall through to
    // the browser API rather than making scanning fail.
    if (nativeHandle) {
      void nativeHandle.remove();
      nativeHandle = null;
    }
  }

  startBrowserWatch();
}

export function stopHeadingWatch(): void {
  if (!started) return;
  started = false;
  if (browserListening && typeof window !== 'undefined') {
    window.removeEventListener('deviceorientationabsolute', onAbs, true);
    window.removeEventListener('deviceorientation', onRel, true);
    browserListening = false;
  }
  if (nativeHandle) {
    void nativeHandle.remove();
    nativeHandle = null;
  }
  try {
    if (Capacitor.getPlatform() === 'android') void PointHeading.stop();
  } catch {
    /* native bridge unavailable */
  }
  heading = null;
  accuracy = null;
}

export function getHeading(): number | null {
  return heading;
}

export function getHeadingAccuracy(): string | null {
  return accuracy;
}
