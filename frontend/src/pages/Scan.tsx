import { useRef, useState } from 'react';
import { Camera, ImageUp, Volume2 } from 'lucide-react';
import { usePhraseLanguages } from '../components/Phrase';
import { MiniMarkdown, Notice, PageHeader, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { canSpeak, speak } from '../lib/utils';

const KINDS = ['Temple signboards', 'Notices and rules', 'Menus', 'Tickets', 'Transport signs', 'Instructions'];

export default function Scan() {
  const langs = usePhraseLanguages();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [hint, setHint] = useState('hi');
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return setErr('Please choose a JPEG, PNG or WebP image.');
    if (f.size > 5 * 1024 * 1024) return setErr('Image is larger than 5 MB.');
    setErr('');
    setRes(null);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setErr('');
    const fd = new FormData();
    fd.append('image', file);
    fd.append('langHint', hint);
    fd.append('target', 'en');
    try { setRes(await api('/language/scan', { form: fd })); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Scan and understand" intro={`Photograph text you can’t read — ${KINDS.join(', ').toLowerCase()} — and get the text, a translation and a plain-English explanation.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="panel p-5">
          <div className="flex flex-wrap gap-2">
            <button className="btn-ink" onClick={() => camRef.current?.click()}><Camera className="h-4 w-4" /> Take photo</button>
            <button className="btn-outline" onClick={() => fileRef.current?.click()}><ImageUp className="h-4 w-4" /> Upload image</button>
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          <label className="mt-4 block">
            <span className="label">Language on the sign (helps text recognition)</span>
            <select className="field" value={hint} onChange={(e) => setHint(e.target.value)}>
              {langs.filter((l) => l.is_indian).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          {preview && <img src={preview} alt="Selected" className="mt-4 max-h-80 w-full rounded-xl object-contain bg-surface" />}
          {err && <Notice tone="danger" className="mt-3">{err}</Notice>}
          <button className="btn-primary mt-4 w-full" disabled={!file || busy} onClick={run}>Read this image</button>
          <p className="mt-2 text-xs text-muted">Images are processed by the server’s OCR provider and are not stored.</p>
        </div>

        <div>
          {busy && <Spinner label="Reading text" />}
          {!res && !busy && <div className="panel border-dashed p-6 text-muted">Results appear here: the original text, the detected language, a translation and what it means.</div>}
          {res && (
            <div className="space-y-4">
              {res.ocr.isDemo && <Notice tone="warn">{res.ocr.notice}</Notice>}
              <section className="panel p-4">
                <h2 className="text-lg">Original text</h2>
                <p className="mt-1 whitespace-pre-wrap text-lg" lang={res.ocr.language ?? undefined}>{res.ocr.text || '—'}</p>
                <p className="mt-1 text-xs text-muted">Language: {langs.find((l) => l.code === res.ocr.language)?.name ?? res.ocr.language ?? 'unknown'} · Read by {res.ocr.provider}</p>
              </section>
              {res.translation && (
                <section className="panel p-4">
                  <h2 className="text-lg">Translation</h2>
                  {res.translation.translatedText ? <p className="mt-1 text-lg">{res.translation.translatedText}</p> : <p className="mt-1 text-ink-2">{res.translation.notice}</p>}
                  {res.translation.pronunciation && <p className="mt-1 text-sm italic text-ink-3">Pronunciation of the original: {res.translation.pronunciation}</p>}
                  {canSpeak() && res.ocr.text && <button className="btn-outline btn-sm mt-2" onClick={() => speak(res.ocr.text, langs.find((l) => l.code === res.ocr.language)?.tts_locale ?? 'hi-IN')}><Volume2 className="h-4 w-4" /> Hear the original</button>}
                </section>
              )}
              <section className="panel border-ink-3/30 bg-[#eef1f8] p-4">
                <h2 className="text-lg">What it means</h2>
                <div className="mt-1"><MiniMarkdown text={res.explanation} /></div>
                <p className="mt-2 text-xs text-muted">Explanation by: {res.explanationProvider}. For allergies or safety-critical notices, confirm with staff.</p>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
