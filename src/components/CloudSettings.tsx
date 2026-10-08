import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, CloudOff, Loader2, RefreshCw } from 'lucide-react';
import { getCloudConfig, isCloudConfigured, saveCloudConfig, testCloudConnection } from '../lib/supabase';

export function CloudSettings({ onStatus }: { onStatus?: (connected: boolean) => void }) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const cfg = getCloudConfig();
    setUrl(cfg.url);
    setKey(cfg.anonKey ? '••••••••' + cfg.anonKey.slice(-6) : '');
    onStatus?.(isCloudConfigured());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [editingKey, setEditingKey] = useState(false);

  async function handleTest() {
    setTesting(true);
    setResult(null);
    const r = await testCloudConnection();
    setResult(r);
    onStatus?.(r.ok);
    setTesting(false);
  }

  function handleSave() {
    const realKey = editingKey || key.startsWith('••••') === false ? key : getCloudConfig().anonKey;
    saveCloudConfig(url, realKey.startsWith('••••') ? getCloudConfig().anonKey : realKey);
    setEditingKey(false);
    void handleTest();
  }

  const configured = isCloudConfigured();

  return (
    <div className="settings-row" style={{ alignItems: 'flex-start' }}>
      <div style={{ flex: 1 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {configured ? <Cloud size={15} /> : <CloudOff size={15} />} Shared cloud (Supabase)
        </h3>
        <p>
          Connect all POINT consoles to one Supabase project so every operator's scans appear in Admin + P.O.I.N.T.
          Create a free project at supabase.com → run <code>supabase/schema.sql</code> → paste URL + anon key here.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10, maxWidth: 420 }}>
          <input
            className="setting-input"
            style={{ width: '100%' }}
            placeholder="https://xyzcompany.supabase.co"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <input
            className="setting-input"
            style={{ width: '100%' }}
            type={editingKey || !key.startsWith('••••') ? 'password' : 'text'}
            placeholder="eyJhbGciOi... (anon public key)"
            value={key}
            onFocus={() => { if (key.startsWith('••••')) { setKey(''); setEditingKey(true); } }}
            onChange={(e) => { setKey(e.target.value); setEditingKey(true); }}
            spellCheck={false}
            autoComplete="off"
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="button button-small" onClick={handleSave} disabled={!url.trim() || !key.trim() || key.startsWith('••••')}>
              Save
            </button>
            <button className="button button-small" onClick={() => void handleTest()} disabled={testing || !configured}>
              {testing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Test connection
            </button>
          </div>
          {result && (
            <div className={result.ok ? 'cloud-ok' : 'inline-error'} role="status" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {result.ok && <CheckCircle2 size={15} />}
              <span>{result.message}</span>
            </div>
          )}
          {!result && configured && (
            <p className="muted" style={{ fontSize: 11 }}>Cloud sync is ON — scans push automatically after each change.</p>
          )}
          {!configured && <p className="muted" style={{ fontSize: 11 }}>Not connected — app works fully offline on this device only.</p>}
        </div>
      </div>
    </div>
  );
}
