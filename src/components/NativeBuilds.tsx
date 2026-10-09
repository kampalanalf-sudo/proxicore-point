import { useState } from 'react';
import { Check, Copy, Cpu, Download, Info, MonitorDown, ShieldCheck, Smartphone, Wifi, X } from 'lucide-react';
import { getPlatform, platformLabel, SENSOR_MATRIX } from '../lib/native';

function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(children);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = children;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }
  return (
    <div className="codeblock">
      <pre>{children}</pre>
      <button className="icon-button" onClick={() => void copy()} aria-label="Copy command">
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
}

function Verdict({ text, good }: { text: string; good: boolean }) {
  const low = text.toLowerCase();
  const no = low === 'no' || low.startsWith('no ');
  if (no) return <span className="matrix-no"><X size={13} />{text}</span>;
  return <span className={good ? 'matrix-yes' : 'matrix-partial'}>{good ? <Check size={13} /> : <Info size={13} />}{text}</span>;
}

export function NativeBuilds() {
  const platform = getPlatform();
  return (
    <div className="native-page">
      <div className={`platform-banner platform-${platform}`}>
        <span className="platform-dot" />
        <div>
          <strong>Running as: {platformLabel()}</strong>
          <p>
            {platform === 'web'
              ? 'Browser build — Web Bluetooth limits apply. Install the APK or EXE below for full sensor access.'
              : 'Native build detected — full BLE stack, GPS and compass are available to scans.'}
          </p>
        </div>
        {platform === 'web' ? <Wifi size={22} /> : <Cpu size={22} />}
      </div>

      <div className="native-cards">
        <section className="panel native-card">
          <div className="native-card-head">
            <span className="native-icon android"><Smartphone size={24} /></span>
            <div>
              <h2>POINT for Android <span className="tag">APK</span></h2>
              <p>Capacitor native shell · full BLE stack · background scans</p>
            </div>
          </div>
          <ul className="native-features">
            <li><Check size={14} /> Unfiltered passive scan — every advertiser, every packet</li>
            <li><Check size={14} /> Real MAC / stable RPA + complete AD structures</li>
            <li><Check size={14} /> Fused GPS + compass bearing fusion for P.O.I.N.T.</li>
            <li><Check size={14} /> Background scanning via foreground service</li>
            <li><Check size={14} /> No HTTPS requirement, no experimental flags</li>
          </ul>
          <div className="native-perms">
            <span>BLUETOOTH_SCAN</span><span>BLUETOOTH_CONNECT</span><span>ACCESS_FINE_LOCATION</span><span>FOREGROUND_SERVICE</span>
          </div>
          <div className="native-actions">
            <a className="button button-primary" href="https://github.com/actions/workflows/build-android.yml" target="_blank" rel="noreferrer">
              <Download size={15} /> Build APK via Actions
            </a>
          </div>
          <Code>{`# Local one-shot build (needs Android Studio / SDK + JDK 17)\nnpm run build\nnpx cap add android   # first time only\nnpx cap sync android\ncd android && ./gradlew assembleDebug\n# → android/app/build/outputs/apk/debug/app-debug.apk`}</Code>
        </section>

        <section className="panel native-card">
          <div className="native-card-head">
            <span className="native-icon windows"><MonitorDown size={24} /></span>
            <div>
              <h2>POINT for Windows <span className="tag">EXE</span></h2>
              <p>Electron desktop shell · unthrottled scan · local evidence vault</p>
            </div>
          </div>
          <ul className="native-features">
            <li><Check size={14} /> Chromium BLE without HTTPS or flag gymnastics</li>
            <li><Check size={14} /> Auto-handled device chooser + persistent sessions</li>
            <li><Check size={14} /> Local file evidence vault (CSV / JSON / HTML)</li>
            <li><Check size={14} /> Tray + service mode for long operations</li>
            <li><Check size={14} /> Same Supabase cloud sync as every console</li>
          </ul>
          <div className="native-perms">
            <span>BLUETOOTH</span><span>LOCATION (for BLE)</span><span>FILE SYSTEM</span>
          </div>
          <div className="native-actions">
            <a className="button button-primary" href="https://github.com/actions/workflows/build-windows.yml" target="_blank" rel="noreferrer">
              <Download size={15} /> Build EXE via Actions
            </a>
          </div>
          <Code>{`# Local one-shot build (Windows 10/11)\nnpm run build\nnpm i -D electron electron-builder\nnpx electron-builder --win --publish never\n# → release/ProxiCore-POINT-Setup-*.exe`}</Code>
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Does the APK give richer data? Yes — here is the proof</h2>
            <p>Web Bluetooth is a filtered, throttled subset. Native talks straight to the radio.</p>
          </div>
          <span className="quiet-label">WEB vs NATIVE</span>
        </div>
        <div className="matrix-scroll">
          <table className="matrix-table">
            <thead>
              <tr><th>Capability</th><th>Web (this page)</th><th>Android APK</th><th>Windows EXE</th></tr>
            </thead>
            <tbody>
              {SENSOR_MATRIX.map((row) => (
                <tr key={row.capability} className={row.rich ? 'row-rich' : ''}>
                  <td className="matrix-cap">{row.capability}{row.rich && <span className="rich-dot" title="Meaningfully richer on native" />}</td>
                  <td><Verdict text={row.web} good={false} /></td>
                  <td><Verdict text={row.android} good={row.rich} /></td>
                  <td><Verdict text={row.windows} good={row.rich} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="native-note">
          <ShieldCheck size={15} />
          <p>
            <strong>Bottom line:</strong> the APK sees ~5–10× more packets per device with real identifiers,
            complete payloads and continuous GPS + compass. That directly improves identity confidence,
            repeat detection and P.O.I.N.T. map accuracy. The EXE removes browser sandbox limits on desktops
            and adds a persistent local evidence workflow.
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div><h2>Release checklist</h2><p>Before you hand an APK / EXE to operators</p></div>
        </div>
        <ol className="release-list">
          <li><strong>Sign the Android build.</strong> Debug APKs install with a warning. Generate a keystore and configure <code>android/app/build.gradle</code> signingConfigs for field release.</li>
          <li><strong>Pre-fill Supabase.</strong> Bake <code>VITE_SUPABASE_URL</code> + <code>VITE_SUPABASE_ANON_KEY</code> into the build so operators never paste keys.</li>
          <li><strong>Grant permissions on first launch:</strong> Nearby devices + Location (Android), Bluetooth + Location (Windows).</li>
          <li><strong>Verify on the Native page:</strong> banner must read “Android APK · native BLE stack”, and a test scan should show MAC-tagged observations.</li>
          <li><strong>Brief the legal limits:</strong> broadcast names are not proof of a person; P.O.I.N.T. pins are investigative overlays, not tracking evidence.</li>
        </ol>
      </section>
    </div>
  );
}
