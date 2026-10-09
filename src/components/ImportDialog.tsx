import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, FileText, Image, LoaderCircle, ShieldCheck, Upload, X } from 'lucide-react';
import { deduplicate, formatDistance, parseInput, type Observation, type ParseResult } from '../lib/data';
import { Modal } from './Modal';

interface Props {
  onClose: () => void;
  onImport: (name: string, records: Observation[], warnings: string[], source: 'upload' | 'paste', append: boolean) => void;
  onReference?: () => void;
}

async function prepareImage(file: File): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(2, 3000 / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image processing is not available in this browser. Try the original CSV instead.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  let total = 0;
  for (let i = 0; i < pixels.data.length; i += 40) total += (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3;
  const dark = total / Math.ceil(pixels.data.length / 40) < 115;
  for (let i = 0; i < pixels.data.length; i += 4) {
    let grey = .299 * pixels.data[i] + .587 * pixels.data[i + 1] + .114 * pixels.data[i + 2];
    if (dark) grey = 255 - grey;
    grey = Math.min(255, Math.max(0, (grey - 128) * 1.2 + 128));
    pixels.data[i] = grey; pixels.data[i + 1] = grey; pixels.data[i + 2] = grey;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export function ImportDialog({ onClose, onImport, onReference }: Props) {
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState(false);
  const [isOcr, setIsOcr] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [edit, setEdit] = useState(false);
  const [append, setAppend] = useState(false);
  const [extraWarnings, setExtraWarnings] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const workerRef = useRef<{ terminate: () => Promise<unknown> } | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; void workerRef.current?.terminate(); }; }, []);
  const preview = useMemo<{ result: ParseResult | null; error: string }>(() => {
    if (!text.trim()) return { result: null, error: '' };
    try { return { result: parseInput(text), error: '' }; }
    catch (e) { return { result: null, error: e instanceof Error ? e.message : 'This data could not be read.' }; }
  }, [text]);
  const records = preview.result?.records || [];

  async function readFiles(files: File[]) {
    if (!files.length) return;
    setError('');
    if (files.length > 12) { setError('Import up to 12 files at a time.'); return; }
    if (files.some((f) => f.size > 10 * 1024 * 1024)) { setError('Each file must be smaller than 10 MB.'); return; }
    if (files.some((f) => !/\.(csv|json|txt|png|jpe?g|webp)$/i.test(f.name))) { setError('Choose CSV, JSON, TXT, PNG, JPG, or WebP files.'); return; }
    setBusy(true); setText(''); setProgress(0); setExtraWarnings([]); setReviewed(false);
    const hasImages = files.some((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
    setIsOcr(hasImages); setEdit(hasImages);
    setFileName(files.length === 1 ? files[0].name : `POINT import (${files.length} files)`);
    try {
      let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | null = null;
      if (hasImages) {
        setStatus('Preparing local text recognition...');
        const { createWorker } = await import('tesseract.js');
        if (!alive.current) return;
        worker = await createWorker('eng', 1, { logger: (message) => {
          if (alive.current && message.status === 'recognizing text') setProgress(Math.round(message.progress * 100));
        } });
        if (!alive.current) { await worker.terminate(); return; }
        workerRef.current = worker;
      }
      const texts: string[] = [];
      for (let i = 0; i < files.length; i++) {
        if (!alive.current) return;
        const file = files[i];
        setStatus(`Reading ${file.name} (${i + 1}/${files.length})`);
        if (/\.(png|jpe?g|webp)$/i.test(file.name) && worker) {
          const image = await prepareImage(file);
          const { data } = await worker.recognize(image);
          texts.push(data.text);
        } else texts.push(await file.text());
      }
      if (!alive.current) return;
      if (texts.length === 1) setText(texts[0]);
      else {
        const results = texts.map((t) => parseInput(t));
        const combined = results.flatMap((r) => r.records);
        const unique = deduplicate(combined);
        const duplicateCount = combined.length - unique.length + results.reduce((sum, r) => sum + r.duplicates, 0);
        setExtraWarnings([
          ...new Set(results.flatMap((r) => r.warnings).filter((w) => !w.includes('duplicate'))),
          ...results.flatMap((result, index) => result.records.length ? [] : [`No records were recognized in ${files[index].name}. This file was not included.`]),
          ...(duplicateCount ? [`${duplicateCount} exact duplicates removed across files.`] : []),
        ]);
        setText(JSON.stringify(unique, null, 2));
      }
      setProgress(100);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? `Could not read the files: ${e.message}. You can also paste the source data.` : 'Could not read the files. Try the original CSV or paste your data.');
    } finally {
      await workerRef.current?.terminate(); workerRef.current = null;
      if (alive.current) setBusy(false);
    }
  }

  const warnings = [...new Set([...(preview.result?.warnings || []), ...extraWarnings])];
  return <Modal title="Import POINT data" eyebrow="MAKE SENSE OF YOUR SIGNALS" onClose={onClose} className="import-modal">
    <p className="modal-description">Bring in an export, a device record, or a screenshot. We will take care of the structure.</p>
    <div className="segmented-control import-tabs"><button disabled={busy} className={tab === 'file' ? 'active' : ''} onClick={() => setTab('file')}><Upload size={15} />Upload files</button><button disabled={busy} className={tab === 'paste' ? 'active' : ''} onClick={() => { setTab('paste'); setEdit(true); }}><FileText size={15} />Paste data</button></div>
    <div className="modal-body">
      <input ref={inputRef} type="file" accept=".csv,.json,.txt,.png,.jpg,.jpeg,.webp" multiple hidden onChange={(e) => { void readFiles(Array.from(e.target.files || [])); e.target.value = ''; }} />
      {tab === 'file' && !text && <div className={`drop-zone ${dragging ? 'is-dragging' : ''} ${busy ? 'is-busy' : ''}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) void readFiles(Array.from(e.dataTransfer.files)); }}>
        <div className="upload-mark">{busy ? <LoaderCircle size={29} className="spin" /> : <Upload size={29} strokeWidth={1.5} />}</div>
        <h3>{busy ? 'Reading your signals' : 'Drop your files here'}</h3>
        <p>{busy ? status : <>or <button className="text-button" onClick={() => inputRef.current?.click()}>browse files</button> on your device</>}</p>
        {busy ? <div className="import-progress" role="progressbar" aria-label="Reading file" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${Math.max(5, progress)}%` }} /></div> : <span className="file-types">CSV, JSON, TXT, PNG, JPG, WEBP <span>/</span> up to 10 MB each</span>}
      </div>}
      {text && tab === 'file' && <div className="loaded-file"><span className="loaded-file-icon">{isOcr ? <Image size={21} /> : <FileText size={21} />}</span><div><strong>{fileName}</strong><span>{isOcr ? 'Text extracted locally. Please review it below.' : 'Ready to analyze'}</span></div><CheckCircle2 size={18} className="text-accent" /><button className="icon-button" aria-label="Remove file" onClick={() => { setText(''); setFileName(''); setError(''); setIsOcr(false); setExtraWarnings([]); }}><X size={17} /></button></div>}
      {(tab === 'paste' || (text && edit)) && <label className="data-text-label"><span>{isOcr ? 'Review extracted text' : 'CSV or JSON data'}<span className="muted">Editable</span></span><textarea spellCheck={false} className="data-textarea" aria-label={isOcr ? 'Review and correct extracted text' : 'Paste CSV or JSON data'} value={text} onChange={(e) => setText(e.target.value)} placeholder={'name,dist,rssi,bearing,timestamp,lat,lon\nBLE-5DD4,1.2,-68,165,2026-09-22T00:15:26Z,0.4011,32.6206'} /></label>}
      {isOcr && text && <p className="ocr-note">OCR can misread decimal points, minus signs, and device names. Check the extracted text against your screenshot before continuing.</p>}
      {(error || preview.error) && <div className="inline-error" role="alert">{error || preview.error}</div>}
      {text && !preview.error && !records.length && <div className="inline-error" role="alert">No observations found. Use the CSV columns shown above, a JSON device record, or a clearer device-detail screenshot. A radar image alone does not contain complete records.</div>}
      {!!records.length && <div className="import-preview"><div className="preview-heading"><span><Check size={15} />{records.length} valid observations</span>{tab === 'file' && !isOcr && <button className="text-button" onClick={() => setEdit(!edit)}>{edit ? 'Hide source' : 'Edit source'}</button>}</div><table><thead><tr><th>Device</th><th>RSSI</th><th>Distance</th></tr></thead><tbody>{records.slice(0, 3).map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.rssi === null ? '--' : `${Math.round(r.rssi)} dBm`}</td><td>{formatDistance(r.distance)}</td></tr>)}</tbody></table>{records.length > 3 && <div className="preview-more">and {records.length - 3} more observations</div>}</div>}
      {warnings.map((warning) => <p className="import-warning" key={warning}>{warning}</p>)}
      {isOcr && !!records.length && <label className="checkbox-label append-option"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />I have checked the extracted values against my screenshots</label>}
      {!!records.length && <label className="checkbox-label append-option"><input type="checkbox" checked={append} onChange={(e) => setAppend(e.target.checked)} />Add to the current session instead of creating a new one</label>}
      {!text && !busy && onReference && <button className="reference-link" onClick={onReference}>Need a file? <span>Use your own CSV or JSON export <ArrowRight size={13} /></span></button>}
      <div className="local-note"><ShieldCheck size={16} /><span>Files are processed in your browser, never uploaded. Screenshot OCR downloads a language model on first use.</span></div>
    </div>
    <div className="modal-footer"><button className="button" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !records.length || !!preview.error || (isOcr && !reviewed)} onClick={() => onImport(fileName || 'Pasted POINT data', records, warnings, tab === 'paste' ? 'paste' : 'upload', append)}>Analyze data<ArrowRight size={15} /></button></div>
  </Modal>;
}