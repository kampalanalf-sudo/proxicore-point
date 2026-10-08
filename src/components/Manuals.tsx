import { useState } from 'react';
import { BookOpen, Printer, ShieldCheck, UserCog } from 'lucide-react';

type Tab = 'operator' | 'admin';

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="manual-section">
      <div className="manual-section-head"><span>{n}</span><h3>{title}</h3></div>
      <div className="manual-section-body">{children}</div>
    </section>
  );
}

export function Manuals() {
  const [tab, setTab] = useState<Tab>('operator');
  return (
    <div className="manuals-page">
      <div className="segmented-control manuals-tabs" role="tablist" aria-label="User manuals">
        <button role="tab" aria-selected={tab === 'operator'} className={tab === 'operator' ? 'active' : ''} onClick={() => setTab('operator')}><BookOpen size={15} />Operator Manual</button>
        <button role="tab" aria-selected={tab === 'admin'} className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}><UserCog size={15} />Admin Manual</button>
      </div>

      <div className="panel manual-panel">
        <div className="panel-heading">
          <div>
            <h2>{tab === 'operator' ? 'Operator Manual — field scanning with ProxiCore POINT' : 'Admin Manual — running the P.O.I.N.T. operation'}</h2>
            <p>Person Of Interest Tracking Tool · read before going live</p>
          </div>
          <button className="button button-small" onClick={() => window.print()}><Printer size={14} />Print / PDF</button>
        </div>

        {tab === 'operator' ? (
          <div className="manual-body">
            <Section n="01" title="What you are holding">
              <p>ProxiCore POINT (Person Of Interest Tracking Tool) listens for nearby Bluetooth Low Energy advertisements and turns them into an identity ledger, a radar and a session file. It does <strong>not</strong> hack phones, read message contents, or prove who a person is. A “Person-XXXX” label is a rotating broadcast nickname — treat it as a signal, never as an ID.</p>
              <ul><li>Your scans save on your device and — when Supabase is connected — push to the shared cloud automatically.</li><li>Saving publishes a copy so an admin on any connected console can review it.</li><li>Distances are RSSI path-loss estimates. Bearings are source-reported or layout-only unless you have direction-finding hardware.</li></ul>
            </Section>
            <Section n="02" title="Sign in and set up (2 minutes)">
              <ol><li>Open the app, choose <strong>Register</strong> once, then <strong>Sign in</strong>.</li><li>Open <strong>Settings</strong>: keep <strong>Remember workspace ON</strong>, pick the <strong>Path-loss environment</strong> (Open / Indoor / Dense indoor), turn <strong>Radar audio</strong> on if you want proximity tones.</li><li>If you will use AI summaries, paste your <strong>Groq API key</strong> (starts <code>gsk_</code>) in Settings. It never leaves your browser except to call Groq.</li><li>Use Chrome or Edge on HTTPS or localhost with Bluetooth switched on.</li></ol>
            </Section>
            <Section n="03" title="Run a production scan">
              <ol><li>Go to <strong>Overview</strong> → press <strong>SCAN</strong> on the radar (or the top <strong>Scan</strong> button).</li><li>Allow the browser Bluetooth prompt. Keep the tab visible — background tabs pause scanning.</li><li>Watch the count climb. Tap any blip to inspect name, RSSI, estimated range, payload and history.</li><li>Press <strong>STOP</strong> when done. The session auto-saves and becomes visible to your admin.</li></ol>
              <p><strong>No devices?</strong> Check Bluetooth is on, you are on HTTPS, another app is not holding the adapter, and you accepted the permission. Safari and Firefox cannot do passive BLE scans — use Chrome/Edge.</p>
            </Section>
            <Section n="04" title="Read the radar correctly">
              <ul><li><strong>Rings = estimated metres</strong> from RSSI, not tape-measure truth. Walls and bodies shrink or stretch them.</li><li><strong>Angle = layout aid.</strong> Ordinary BLE cannot measure direction. Imported bearings are shown as reported; live unknowns are spread for visibility and marked as such.</li><li><strong>Colour = confidence/proximity,</strong> not threat level. Green near, blue mid, amber far/weak.</li><li><strong>Audio:</strong> higher, faster pings mean a closer estimate. Mute from the speaker icon any time.</li></ul>
            </Section>
            <Section n="05" title="Identities and duplicates">
              <p>Open <strong>Identities</strong> to see the ledger. The same physical beacon seen under two names merges only when a stable token matches: fingerprint, device ID, iBeacon UUID+major/minor, Eddystone UID, or manufacturer/service payload hash. Rotating labels alone never merge.</p>
              <ul><li><strong>High</strong> = hardware-grade match. <strong>Medium</strong> = stable-name or prefix match. <strong>Low</strong> = single rotating label.</li><li>Use <strong>Aliases</strong> to see which names collapsed into one key, and <strong>Appearances</strong> to see repeat sightings.</li><li>Export CSV/JSON from the device drawer or the session for evidence handling.</li></ul>
            </Section>
            <Section n="06" title="AI analysis and exports">
              <ul><li><strong>Identities → Analyze now</strong> streams a Groq summary of repeats, alias groups and ranging confidence. Review it — AI can misread weak data.</li><li><strong>Export report</strong> offers printable HTML (with limitations printed on it), CSV and JSON.</li><li>Never paste screenshots of people, faces or private chats into the importer. Import only your own capture files.</li></ul>
            </Section>
            <Section n="07" title="Cloud sync — getting your scans to admin">
              <ol><li>Ask your admin for the Supabase <strong>Project URL</strong> and <strong>anon key</strong> (or the Vercel env already has them).</li><li>Open <strong>Settings → Shared cloud</strong>, paste both, <strong>Save → Test connection</strong>. You want “Connected. Tables are reachable.”</li><li>That’s it — every scan and import pushes automatically a moment after each change. Top bar shows <strong>Cloud · N ops</strong> once admins are visible.</li><li>If you see <strong>Cloud error</strong>, keep working offline and tell your admin the exact message — your local sessions are safe.</li></ol>
            </Section>
            <Section n="07" title="Rules of the road">
              <p><ShieldCheck size={14} /> Scan only where you are authorised, tell your supervisor what you collected, and delete sessions you no longer need (Sessions → trash). Clearing browser storage wipes saved work — export first.</p>
            </Section>
            <Section n="08" title="Native APK / EXE — when to switch">
              <p>If your admin issued the <strong>Android APK</strong> or <strong>Windows EXE</strong> (see sidebar → <strong>APK / EXE</strong>), prefer it over the browser. The APK sees more packets per device with real MACs, complete payloads, background scanning and fused GPS + compass — identity confidence and P.O.I.N.T. accuracy both jump. The EXE removes HTTPS/flag friction on desktops and adds a local evidence vault. Grant <strong>Nearby devices + Location</strong> on first launch, then scan exactly as above.</p>
            </Section>
          </div>
        ) : (
          <div className="manual-body">
            <Section n="01" title="What the admin owns">
              <p>As admin you see <strong>every published workspace across all connected consoles</strong> — every operator, every session, every observation — plus the combined <strong>P.O.I.N.T. map</strong> that overlays all scanning consoles around your own live GPS position. Without Supabase you only see this device; with it you see the whole operation. You never get personal identities from BLE. Your job is coverage, quality and lawful use.</p>
            </Section>
            <Section n="02" title="Connect Supabase (5 minutes, once)">
              <ol><li>Create a free project at <strong>supabase.com</strong> → open <strong>SQL Editor → New query</strong>.</li><li>Paste the full contents of <code>supabase/schema.sql</code> from this repo → <strong>Run</strong>. You should get “Success” for <code>point_operators</code>, <code>point_sessions</code>, <code>point_observations</code>.</li><li>Copy <strong>Project Settings → API → Project URL</strong> and <strong>anon public key</strong>.</li><li>In POINT → <strong>Settings → Shared cloud</strong> paste both → <strong>Save → Test connection</strong>. Share the same two values with every operator (or bake them into Vercel as <code>VITE_SUPABASE_URL</code> / <code>VITE_SUPABASE_ANON_KEY</code>).</li><li>Verify: run a scan on an operator console, then check <strong>Admin</strong> shows a <strong>cloud</strong> badge and the new observations. P.O.I.N.T. refreshes every 15 s + live.</li></ol>
              <p>If Test says tables are missing, re-run the SQL. If it says RLS blocked the read, confirm the three “open policies” from the schema file exist under Authentication → Policies.</p>
            </Section>
            <Section n="03" title="Accounts and access">
              <ol><li>Sign in with your admin account. Only <code>role: admin</code> sees <strong>Admin</strong> and <strong>P.O.I.N.T.</strong> in the sidebar.</li><li>Create operator accounts via the login screen <strong>Register</strong> flow, or let operators self-register on their own consoles — with Supabase they appear in Admin automatically.</li><li>Remember: app login is browser-local. Anyone with the machine profile can open these accounts — protect the OS login. Supabase stores scan data, not passwords.</li><li>To revoke, delete the user row from localStorage (<code>proxicore-users-v1</code>) and the matching row in <code>point_operators</code>, or clear that operator’s sessions.</li></ol>
            </Section>
            <Section n="04" title="Review scans (Admin page)">
              <ol><li>Open <strong>Admin</strong>: operators, session counts, signal counts, last-active. Rows badged <strong>cloud</strong> came from Supabase; <strong>local</strong> came from this browser.</li><li>Click any operator to open their published scans read-only in your console.</li><li>Check warnings (duplicates removed, missing dates, unknown measurements) before quoting numbers.</li><li>Use <strong>Signal analysis</strong> and <strong>Identities</strong> on their data exactly as you would your own.</li></ol>
            </Section>
            <Section n="05" title="Run P.O.I.N.T. — the combined map">
              <ol><li>Open <strong>P.O.I.N.T.</strong> in the sidebar (admin only).</li><li>Press <strong>Show my location</strong> and allow GPS. The blue <strong>YOU</strong> marker is your console. Keep it locked — estimated overlays project from it.</li><li>Every identity seen by any console appears: <strong>solid pins</strong> are recorded GPS fixes from imports; <strong>soft projected pins</strong> are RSSI path-loss estimates drawn around you.</li><li>Filter by console, toggle projected positions off for a fixes-only view, click any row to fly to it.</li></ol>
              <p>How to brief it: “Within ~X m of me, high-confidence beacon Y seen N× by consoles A and B. Bearing is estimated, not measured — do not treat the pin as a person’s location.” Map tiles come from OpenStreetMap and need internet; scan rows sync through your Supabase project.</p>
            </Section>
            <Section n="06" title="Quality control checklist">
              <ul><li>Path-loss environment matches the venue (Settings → Open n=2.0 / Indoor 2.7 / Dense 3.5)?</li><li>RSSI spread under ~8 dB across 3+ hits before calling a range “high confidence”?</li><li>Repeats backed by fingerprint/UUID/payload — not just the same “Person-” nickname?</li><li>Coordinates understood as <em>scanner</em> positions, not target GPS?</li><li>Exports carry the limitations footer before they leave the team?</li></ul>
            </Section>
            <Section n="07" title="Privacy, safety, legal">
              <p>BLE scanning can be sensitive. Authorise operations in writing, minimise collection, retain only what the mission needs, and never present a broadcast name as proof of a person’s presence or identity. Manufacturer IDs do not prove model or ownership. Supabase holds raw observations — restrict project access to authorised staff and rotate keys if exposed. If in doubt, escalate before acting on a P.O.I.N.T. pin.</p>
            </Section>
            <Section n="08" title="Ship the APK / EXE to operators">
              <ol><li>Push a tag or dispatch <code>.github/workflows/build-android.yml</code> / <code>build-windows.yml</code> → download the APK / EXE artifact.</li><li>Bake <code>VITE_SUPABASE_URL</code> + <code>VITE_SUPABASE_ANON_KEY</code> into CI env so consoles sync with zero setup.</li><li>Sign the APK (release keystore) and code-sign the EXE before field issue.</li><li>Verify on-device: sidebar → <strong>APK / EXE</strong> banner must read “Android APK · native BLE stack”, with MAC-tagged test observations.</li><li>Brief operators: grant Nearby devices + Location, keep the app foregrounded for richest GPS, export before uninstalling.</li></ol>
            </Section>
            <Section n="09" title="Troubleshooting">
              <ul><li><strong>Empty map:</strong> no sessions published yet, or GPS denied — check Sessions and site location permission.</li><li><strong>Cloud says tables missing:</strong> re-run <code>supabase/schema.sql</code> in the SQL Editor.</li><li><strong>RLS / policy errors:</strong> confirm the three open policies exist, or tighten them deliberately with Supabase Auth later.</li><li><strong>All pins estimated:</strong> live scans have no per-device GPS by design; import a CSV with lat/lon for fixed pins.</li><li><strong>Scan won’t start (web):</strong> needs Chrome/Edge + HTTPS/localhost + experimental Web Platform features flag — or switch to the APK/EXE.</li><li><strong>APK scan empty:</strong> check Nearby-devices + Location grants, Bluetooth on, and that no other app holds the adapter.</li><li><strong>Storage full:</strong> export, then delete old sessions; each browser profile caps localStorage. Supabase keeps the cloud copy.</li></ul>
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
