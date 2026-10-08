# ProxiCore POINT — Native Builds (APK + EXE)

This repo ships one React codebase that runs in three shells:

| Shell | Tech | Output | BLE engine |
|---|---|---|---|
| Web | Vite SPA | `dist/index.html` (Vercel) | Web Bluetooth `requestLEScan` |
| Android APK | Capacitor 6 + `@capacitor-community/bluetooth-le` | `app-debug.apk` / signed `.aab` | Native Android `BluetoothLeScanner` |
| Windows EXE | Electron + electron-builder | `ProxiCore-POINT-Setup-*.exe` (NSIS) | Chromium BLE in Electron (no HTTPS/flag limits) |

The app auto-detects its shell at runtime (`src/lib/native.ts` → `getPlatform()`)
and picks the richest available engine. No code forks.

---

## 1. Android APK

### What you get beyond the browser
- **Unfiltered passive scan** — every advertiser, no experimental flag.
- **Every packet** (~10 Hz per device) instead of throttled callbacks.
- **Real MAC / stable RPA**, address type, connectable + scannable flags.
- **Complete AD structures**: all manufacturer blocks, all service-data blocks,
  full service-UUID list, appearance, TX power from the packet.
- **BLE 5**: primary/secondary PHY where the handset supports it.
- **Background scanning** via foreground service (screen off, pocketed phone).
- **Fused GPS** (lat/lon/accuracy/altitude/speed) + **compass heading** fused into
  every observation for P.O.I.N.T.
- **No HTTPS requirement.**

### Permissions (auto-injected by CI, see workflow)
`BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `BLUETOOTH_ADVERTISE`,
`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `FOREGROUND_SERVICE`,
plus `bluetooth_le` hardware feature.

### Build locally
```bash
npm run build
npx cap add android   # first time only
npx cap sync android
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

### Build in CI (recommended)
Push or dispatch `.github/workflows/build-android.yml` → download the
`ProxiCore-POINT-android-apk` artifact from the Actions run.

### Release signing
1. `keytool -genkeypair -alias point -keyalg RSA -keysize 2048 -validity 10950 -keystore point.keystore`
2. Add `signingConfigs` + `storeFile/storePassword/keyAlias/keyPassword` to
   `android/app/build.gradle` (keep the keystore in CI secrets, never in git).
3. `./gradlew assembleRelease` → signed APK, or `./gradlew bundleRelease` → `.aab` for Play.

---

## 2. Windows EXE

### What you get beyond the browser
- Same Chromium BLE engine but **no HTTPS requirement**, **no experimental flag**,
  auto-handled device chooser, persistent sessions.
- Local evidence vault (CSV / JSON / HTML straight to disk).
- Tray + long-run mode for fixed observation posts.
- Full Supabase cloud sync — a Windows console is a first-class P.O.I.N.T. node.

### Build locally (on Windows 10/11)
```powershell
npm run build
npm i -D electron electron-builder
npx electron-builder --win --publish never
# → release/ProxiCore-POINT-Setup-*.exe
```

### Build in CI
Push or dispatch `.github/workflows/build-windows.yml` → download the
`ProxiCore-POINT-windows-exe` artifact. Config lives in `electron-builder.yml`,
shell code in `electron/main.cjs` + `electron/preload.cjs`.

### Notes
- First launch pairs over BLE like Chrome; Windows Location service should be on.
- Unsigned EXEs trigger SmartScreen — code-sign with an EV cert for field release.
- The `pointNative` preload bridge is the seam for a future noble-based native
  stack; renderer code needs no changes when it lands.

---

## 3. Pre-filling Supabase for field devices

APK/EXE operators should never paste keys. Either:

- Set `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` in the CI environment before
  `npm run build` (baked into the binary), or
- MDM-push a `point-supabase-url` / `point-supabase-anon` default — the app reads
  localStorage first, env second.

Verify on-device: **APK / EXE page → banner reads “Android APK · native BLE stack”**,
run a 30-second test scan, confirm MAC-tagged observations and cloud badge.

---

## 4. Sensor comparison (why native wins)

See in-app **APK / EXE** page for the full 15-row matrix. Short version:

- **Web:** filtered UUIDs, opaque IDs, throttled callbacks, tab-visible only,
  coarse one-shot GPS, no compass, HTTPS + flag + Chrome-only.
- **APK:** everything above inverted — full AD packets, real MACs, every packet,
  background, fused GPS + compass, works from `file://`.
- **EXE:** desktop convenience + persistence + no sandbox limits; same Chromium
  radio, richer workflow.

That is why identity confidence, repeat detection and P.O.I.N.T. accuracy all
jump on native: more packets × more identifiers × better scanner context.
