import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Dataset, Observation } from './data';
import type { RegistryUser, User } from './auth';

const URL_KEY = 'point-supabase-url';
const ANON_KEY = 'point-supabase-anon';

let client: SupabaseClient | null = null;
let clientKey = '';

export function getCloudConfig(): { url: string; anonKey: string } {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const envUrl = (env.VITE_SUPABASE_URL ?? '').trim();
  const envKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  try {
    return {
      url: localStorage.getItem(URL_KEY)?.trim() || envUrl,
      anonKey: localStorage.getItem(ANON_KEY)?.trim() || envKey,
    };
  } catch {
    return { url: envUrl, anonKey: envKey };
  }
}

export function saveCloudConfig(url: string, anonKey: string) {
  try {
    localStorage.setItem(URL_KEY, url.trim());
    localStorage.setItem(ANON_KEY, anonKey.trim());
  } catch { /* storage unavailable — config lasts for this tab only */ }
  client = null;
  clientKey = '';
}

export function isCloudConfigured(): boolean {
  const { url, anonKey } = getCloudConfig();
  return url.startsWith('https://') && anonKey.length > 20;
}

export function getSupabase(): SupabaseClient | null {
  const { url, anonKey } = getCloudConfig();
  if (!url.startsWith('https://') || anonKey.length < 20) return null;
  const key = `${url}|${anonKey.slice(0, 12)}`;
  if (!client || clientKey !== key) {
    client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    clientKey = key;
  }
  return client;
}

export async function testCloudConnection(): Promise<{ ok: boolean; message: string }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: 'Enter your Supabase URL and anon key first.' };
  try {
    const { error } = await sb.from('point_operators').select('id', { count: 'exact', head: true });
    if (error) {
      if (/relation .* does not exist|table/i.test(error.message)) {
        return { ok: false, message: 'Connected, but tables are missing. Run supabase/schema.sql in the SQL Editor.' };
      }
      if (/row-level security|policy|permission/i.test(error.message)) {
        return { ok: false, message: 'Connected, but RLS blocked the read. Add the open policies from supabase/schema.sql.' };
      }
      return { ok: false, message: `Supabase error: ${error.message}` };
    }
    return { ok: true, message: 'Connected. Tables are reachable.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? `Network error: ${e.message}` : 'Network error reaching Supabase.' };
  }
}

function toRow(o: Observation, sessionId: string, userId: string) {
  return {
    id: o.id,
    session_id: sessionId,
    user_id: userId,
    name: o.name,
    distance: o.distance,
    rssi: o.rssi,
    bearing: o.bearing,
    timestamp: o.timestamp,
    lat: o.lat,
    lon: o.lon,
    // Native-enriched columns — without these, APK/EXE fidelity is lost cross-device.
    mac_address: o.macAddress ?? o.beacon?.macAddress ?? null,
    platform: o.platform ?? o.beacon?.nativeSource ?? undefined,
    scanner_accuracy: o.scannerAccuracy ?? null,
    scanner_altitude: o.scannerAltitude ?? null,
    scanner_speed: o.scannerSpeed ?? null,
    compass_heading: o.compassHeading ?? o.scannerHeading ?? null,
    beacon: o.beacon ?? null,
  };
}

function rowToObservation(o: Record<string, unknown>): Observation {
  const beacon = (o.beacon as Observation['beacon']) ?? undefined;
  const mac = (o.mac_address as string | null) ?? null;
  const platform = (o.platform as Observation['platform'] | null) ?? null;
  return {
    id: o.id as string,
    name: o.name as string,
    distance: (o.distance as number | null) ?? null,
    rssi: (o.rssi as number | null) ?? null,
    bearing: (o.bearing as number | null) ?? null,
    timestamp: (o.timestamp as string | null) ?? null,
    lat: (o.lat as number | null) ?? null,
    lon: (o.lon as number | null) ?? null,
    beacon,
    macAddress: mac ?? undefined,
    platform: platform ?? undefined,
    scannerAccuracy: (o.scanner_accuracy as number | null) ?? null,
    scannerAltitude: (o.scanner_altitude as number | null) ?? null,
    scannerSpeed: (o.scanner_speed as number | null) ?? null,
    compassHeading: (o.compass_heading as number | null) ?? null,
  };
}

/** Push one operator's whole workspace. Debounce this at the call site. */
export async function pushWorkspaceToCloud(user: User, datasets: Dataset[], activeId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from('point_operators').upsert(
    { id: user.id, username: user.username, display_name: user.displayName, role: user.role, last_active: new Date().toISOString() },
    { onConflict: 'id' },
  );
  for (const d of datasets) {
    const { error: sErr } = await sb.from('point_sessions').upsert(
      { id: d.id, user_id: user.id, name: d.name, source: d.source, imported_at: d.importedAt, warnings: d.warnings },
      { onConflict: 'id' },
    );
    if (sErr) throw new Error(`Session sync failed: ${sErr.message}`);
    // Replace observations for sessions we own (simple + correct for scan snapshots)
    await sb.from('point_observations').delete().eq('session_id', d.id);
    if (d.records.length) {
      // Chunk to stay under payload limits
      for (let i = 0; i < d.records.length; i += 500) {
        const chunk = d.records.slice(i, i + 500).map((r) => toRow(r, d.id, user.id));
        const { error: oErr } = await sb.from('point_observations').insert(chunk);
        if (oErr) throw new Error(`Observation sync failed: ${oErr.message}`);
      }
    }
  }
  // Track which session is active
  await sb.from('point_operators').update({ last_active: new Date().toISOString() }).eq('id', user.id);
  void activeId;
}

/** Pull every operator workspace — what powers Admin + P.O.I.N.T. */
export async function fetchAllWorkspacesFromCloud(): Promise<RegistryUser[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const [{ data: ops, error: opErr }, { data: sessions, error: sErr }, { data: obs, error: oErr }] = await Promise.all([
    sb.from('point_operators').select('*').order('last_active', { ascending: false }).limit(200),
    sb.from('point_sessions').select('*').order('imported_at', { ascending: false }).limit(500),
    sb.from('point_observations').select('*').order('timestamp', { ascending: false }).limit(20000),
  ]);
  if (opErr) throw new Error(`Operators: ${opErr.message}`);
  if (sErr) throw new Error(`Sessions: ${sErr.message}`);
  if (oErr) throw new Error(`Observations: ${oErr.message}`);

  const bySession = new Map<string, typeof obs>();
  for (const o of obs ?? []) {
    const list = bySession.get(o.session_id) ?? [];
    list.push(o);
    bySession.set(o.session_id, list);
  }
  return (ops ?? []).map((op) => {
    const own = (sessions ?? []).filter((s) => s.user_id === op.id);
    return {
      id: op.id as string,
      username: op.username as string,
      displayName: op.display_name as string,
      role: (op.role as 'admin' | 'analyst') ?? 'analyst',
      lastActive: (op.last_active as string) ?? new Date().toISOString(),
      activeId: own[0]?.id ?? '',
      datasets: own.map((s) => ({
        id: s.id as string,
        name: s.name as string,
        source: (s.source as Dataset['source']) ?? 'scan',
        importedAt: (s.imported_at as string) ?? new Date().toISOString(),
        warnings: (s.warnings as string[]) ?? [],
        records: (bySession.get(s.id) ?? []).map((o) => rowToObservation(o as Record<string, unknown>)),
      })),
    };
  });
}

/** Delete a session and its observations in the cloud so deletes propagate cross-device. */
export async function deleteSessionFromCloud(sessionId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.from('point_sessions').delete().eq('id', sessionId);
  if (error) throw new Error(`Cloud delete failed: ${error.message}`);
}

/** Remove an operator entirely from the cloud (revoke a device). */
export async function deleteOperatorFromCloud(userId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.from('point_operators').delete().eq('id', userId);
  if (error) throw new Error(`Cloud delete failed: ${error.message}`);
}

/** Live subscription: re-pull when anything changes. Returns unsubscribe. */
export function subscribeToCloud(onChange: () => void): () => void {
  const sb = getSupabase();
  if (!sb) return () => undefined;
  const ch = sb
    .channel('point-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'point_observations' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'point_sessions' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'point_operators' }, onChange)
    .subscribe();
  return () => {
    void sb.removeChannel(ch);
  };
}
