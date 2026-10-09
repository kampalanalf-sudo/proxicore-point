import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Sparkles, Square } from 'lucide-react';
import { analyzeWithGroq } from '../lib/groq';
import type { TrackedDevice } from '../lib/identity';
import type { Observation } from '../lib/data';

export function AiPanel({ apiKey, devices, records, onNeedKey }: { apiKey: string; devices: TrackedDevice[]; records: Observation[]; onNeedKey: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  async function run() {
    if (!apiKey.trim()) { onNeedKey(); return; }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setError(''); setText('');
    try {
      await analyzeWithGroq(apiKey, devices, records, setText, controller.signal);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally { setBusy(false); }
  }

  return (
    <section className="panel ai-panel">
      <div className="panel-heading">
        <div><h2>Live Groq analysis</h2><p>llama-3.3-70b-versatile · session snapshot, not a people search</p></div>
        {busy
          ? <button className="button button-small" onClick={() => abort.current?.abort()}><Square size={13} />Stop</button>
          : <button className="button button-small button-accent-quiet" onClick={() => void run()}><Sparkles size={14} />Analyze now</button>}
      </div>
      <div className="ai-body">
        {busy && !text && <p className="ai-status"><LoaderCircle size={15} className="spin" />Reading identities and ranging…</p>}
        {error && <div className="inline-error" role="alert">{error}</div>}
        {text && <div className="ai-markdown">{text.split('\n').map((line, i) => line.startsWith('### ') ? <h4 key={i}>{line.slice(4)}</h4> : line.startsWith('## ') ? <h3 key={i}>{line.slice(3)}</h3> : line.startsWith('# ') ? <h3 key={i}>{line.slice(2)}</h3> : line.startsWith('- ') ? <li key={i}>{line.slice(2)}</li> : <p key={i}>{line || '\u00a0'}</p>)}</div>}
        {!text && !busy && !error && <p className="ai-placeholder">Run analysis to summarize repeats, aliases, and ranging confidence. Broadcast names are not personal identities.</p>}
      </div>
    </section>
  );
}
