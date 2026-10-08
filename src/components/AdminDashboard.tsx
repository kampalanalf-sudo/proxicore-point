import { ArrowUpRight, Cloud, HardDrive, Shield, Users } from 'lucide-react';
import { registryList, type RegistryUser } from '../lib/auth';
import { formatDate } from '../lib/data';
import { trackDevices } from '../lib/identity';
import { isCloudConfigured } from '../lib/supabase';

export function AdminDashboard({ onOpen, cloudUsers = [], cloudError = '' }: { onOpen: (entry: RegistryUser) => void; cloudUsers?: RegistryUser[]; cloudError?: string }) {
  const local = registryList();
  const cloud = isCloudConfigured();
  // Merge: cloud wins for same user id, local fills gaps
  const merged = new Map<string, RegistryUser & { origin: 'cloud' | 'local' }>();
  for (const u of local) merged.set(u.id, { ...u, origin: 'local' });
  for (const u of cloudUsers) merged.set(u.id, { ...u, origin: 'cloud' });
  const users = [...merged.values()].sort((a, b) => b.lastActive.localeCompare(a.lastActive));
  const totalObs = users.reduce((sum, user) => sum + user.datasets.reduce((n, d) => n + d.records.length, 0), 0);
  return (
    <div className="admin-page">
      <div className="metrics-row">
        <div className="metric"><div className="metric-label"><span>Published operators</span><Users size={17} /></div><div className="metric-value">{users.length}</div><div className="metric-description">Accounts with saved scan sessions</div></div>
        <div className="metric"><div className="metric-label"><span>Observations</span><Shield size={17} /></div><div className="metric-value">{totalObs}</div><div className="metric-description">Across every published workspace</div></div>
      </div>
      {cloudError ? <div className="inline-error" role="alert">{cloudError}</div> : null}
      <section className="panel sessions-panel">
        <div className="panel-heading"><div><h2>All operators</h2><p>{cloud ? 'Supabase cloud + this device merged' : 'Local device only — connect Supabase in Settings for all users'}</p></div><span className="quiet-label">{cloud ? 'CLOUD LIVE' : 'LOCAL ONLY'}</span></div>
        <div className="sessions-table-head admin-head"><span>Operator</span><span>Role</span><span>Sessions</span><span>Signals</span><span>Last active</span><span /></div>
        {users.map((user) => {
          const observations = user.datasets.reduce((n, d) => n + d.records.length, 0);
          const identities = trackDevices(user.datasets.flatMap((d) => d.records)).length;
          return (
            <div className="session-row" key={user.id}>
              <div className="session-row-name"><span className="file-icon">{user.displayName.slice(0, 1).toUpperCase()}</span><div><button onClick={() => onOpen(user)}>{user.displayName} {user.origin === 'cloud' ? <Cloud size={12} style={{ display: 'inline', verticalAlign: -2 }} /> : <HardDrive size={12} style={{ display: 'inline', verticalAlign: -2 }} />}</button><p>@{user.username} · {user.origin}</p></div></div>
              <span className="source-label">{user.role}</span>
              <span className="mono">{user.datasets.length}</span>
              <span className="mono">{observations} / {identities} ids</span>
              <span className="source-label">{formatDate(user.lastActive)}</span>
              <div className="session-row-actions"><button className="icon-button" aria-label={`Open ${user.displayName}'s scans`} onClick={() => onOpen(user)}><ArrowUpRight size={17} /></button></div>
            </div>
          );
        })}
        {!users.length && <div className="empty-state"><h3>No published scans yet</h3><p>Analysts publish a copy of their workspace to this browser when they save sessions.</p></div>}
      </section>
      <p className="analysis-note">{cloud ? 'Cross-device via Supabase: every connected console (web, APK, EXE) appears here, refreshed every 15s and live via realtime. Delete propagates everywhere.' : 'Local device only — connect Supabase in Settings to see every operator across all devices.'} BLE identifiers never establish a person’s identity.</p>
    </div>
  );
}
