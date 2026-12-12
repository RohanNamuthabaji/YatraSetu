import { useEffect, useState } from 'react';
import { ArrowLeftRight, Copy, Mic, Share2, Volume2 } from 'lucide-react';
import { usePhraseLanguages } from '../components/Phrase';
import { Notice, PageHeader, Tabs, useToast } from '../components/ui';
import { api } from '../lib/api';
import { canSpeak, copyText, cx, shareOrCopy, speak } from '../lib/utils';

type Mode = 'text' | 'conversation' | 'phrases';
interface Turn { who: 'me' | 'them'; original: string; translated: string | null; pron: string | null; lang: string }

export default function Translator() {
  const langs = usePhraseLanguages();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('text');
  const [source, setSource] = useState('en');
  const [target, setTarget] = useState('hi');
  const [text, setText] = useState('');
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<any>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [convIn, setConvIn] = useState('');
  const [phrases, setPhrases] = useState<any[]>([]);
  useEffect(() => { api('/system/providers').then(setProviders).catch(() => undefined); }, []);
  useEffect(() => { if (mode === 'phrases') api(`/language/phrases?lang=${target === 'en' ? 'hi' : target}`).then((r) => setPhrases(r.phrases)); }, [mode, target]);

  const locale = (code: string) => langs.find((l) => l.code === code)?.tts_locale ?? code;
  const doTranslate = async (t: string, s: string, g: string) => api('/language/translate', { body: { text: t, source: s, target: g } });

  const selector = (value: string, onChange: (v: string) => void, label: string, allowAuto = false) => (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {allowAuto && <option value="auto">Detect language</option>}
      <optgroup label="Indian languages">{langs.filter((l) => l.is_indian).map((l) => <option key={l.code} value={l.code}>{l.name} — {l.native_name}</option>)}</optgroup>
      <optgroup label="International">{langs.filter((l) => !l.is_indian).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</optgroup>
    </select>
  );

  // Speech-to-text where the browser supports it (Chrome/Edge/Safari).
  const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null;
  const listen = (lang: string, onText: (t: string) => void) => {
    if (!SR) return toast('Voice input is not supported in this browser', 'info');
    const r = new SR();
    r.lang = locale(lang);
    r.onresult = (e: any) => onText(e.results[0][0].transcript);
    r.onerror = () => toast('Could not hear that — try again', 'error');
    r.start();
  };

  return (
    <div>
      <PageHeader title="Smart Translator" intro="Translate text, hold a two-way conversation, or browse travel phrases with pronunciation." />
      {providers?.translation.provider === 'demo' && (
        <Notice tone="warn" className="mb-5">Free-text machine translation isn’t configured on this server, so only phrasebook sentences translate. Ask the administrator to add Google Translate or LibreTranslate in <code>.env</code>.</Notice>
      )}
      <Tabs<Mode> value={mode} onChange={setMode} tabs={[{ id: 'text', label: 'Text' }, { id: 'conversation', label: 'Conversation' }, { id: 'phrases', label: 'Travel phrases' }]} />

      {mode === 'text' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <div className="mb-2 flex gap-2">
              {selector(source, setSource, 'From language', true)}
              <button className="btn-ghost px-2" aria-label="Swap languages" onClick={() => { if (source !== 'auto') { setSource(target); setTarget(source); } }}><ArrowLeftRight className="h-5 w-5" /></button>
            </div>
            <textarea className="field min-h-40 text-lg" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste text" aria-label="Text to translate" maxLength={2000} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-ink" disabled={busy || !text.trim()} onClick={async () => { setBusy(true); try { setRes(await doTranslate(text.trim(), source, target)); } catch (e) { setRes({ error: (e as Error).message }); } finally { setBusy(false); } }}>Translate</button>
              {SR && <button className="btn-outline" onClick={() => listen(source === 'auto' ? 'en' : source, setText)}><Mic className="h-4 w-4" /> Speak</button>}
            </div>
          </div>
          <div className="panel p-4">
            <div className="mb-2">{selector(target, setTarget, 'To language')}</div>
            <div className="min-h-40 rounded-[10px] bg-surface p-3">
              {res?.error && <p className="text-kumkum">{res.error}</p>}
              {res && !res.error && (res.translatedText ? (
                <>
                  <p className="text-[22px] font-semibold" lang={target}>{res.translatedText}</p>
                  {res.pronunciation && <p className="mt-1 italic text-ink-3">Say: {res.pronunciation}</p>}
                  {res.sourceLanguage && <p className="mt-2 text-xs text-muted">Detected: {langs.find((l) => l.code === res.sourceLanguage)?.name ?? res.sourceLanguage} · {res.provider}</p>}
                </>
              ) : <p className="text-ink-2">{res.notice}</p>)}
              {!res && <p className="text-muted">Translation appears here.</p>}
            </div>
            {res?.translatedText && (
              <div className="mt-3 flex flex-wrap gap-2">
                {canSpeak() && <button className="btn-outline btn-sm" onClick={() => speak(res.translatedText, locale(target))}><Volume2 className="h-4 w-4" /> Listen</button>}
                <button className="btn-outline btn-sm" onClick={async () => { await copyText(res.translatedText); toast('Copied', 'info'); }}><Copy className="h-4 w-4" /> Copy</button>
                <button className="btn-outline btn-sm" onClick={async () => { const r = await shareOrCopy({ title: 'Translation', text: `${text}\n${res.translatedText}` }); if (r === 'copied') toast('Copied to share', 'info'); }}><Share2 className="h-4 w-4" /> Share</button>
              </div>
            )}
            {res?.notice && res.translatedText && <p className="mt-2 text-xs text-muted">{res.notice}</p>}
          </div>
        </div>
      )}

      {mode === 'conversation' && (
        <div className="max-w-3xl">
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div><span className="label">I speak</span>{selector(source === 'auto' ? 'en' : source, setSource, 'My language')}</div>
            <div><span className="label">They speak</span>{selector(target, setTarget, 'Their language')}</div>
          </div>
          <div className="min-h-64 space-y-3 rounded-[14px] border border-stone bg-white p-4">
            {turns.length === 0 && <p className="text-muted">Take turns typing (or speaking). Each message is translated for the other person.</p>}
            {turns.map((t, i) => (
              <div key={i} className={cx('max-w-[85%] rounded-2xl px-4 py-2.5', t.who === 'me' ? 'ml-auto bg-ink text-white' : 'bg-marigold-soft')}>
                <p className="text-sm opacity-75">{t.original}</p>
                <p className="text-lg font-semibold" lang={t.lang}>{t.translated ?? '(translation unavailable in demo mode)'}</p>
                {t.pron && <p className="text-sm italic opacity-80">{t.pron}</p>}
                {t.translated && canSpeak() && <button className="mt-1 text-sm underline" onClick={() => speak(t.translated!, locale(t.lang))}>Play</button>}
              </div>
            ))}
          </div>
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => e.preventDefault()}>
            <input className="field min-w-0 flex-1" value={convIn} onChange={(e) => setConvIn(e.target.value)} placeholder="Type a message" aria-label="Conversation message" />
            {(['me', 'them'] as const).map((who) => (
              <button key={who} type="button" className={who === 'me' ? 'btn-ink' : 'btn-primary'} disabled={!convIn.trim()} onClick={async () => {
                const from = who === 'me' ? (source === 'auto' ? 'en' : source) : target;
                const to = who === 'me' ? target : (source === 'auto' ? 'en' : source);
                const r = await doTranslate(convIn.trim(), from, to).catch(() => null);
                setTurns((x) => [...x, { who, original: convIn.trim(), translated: r?.translatedText ?? null, pron: r?.pronunciation ?? null, lang: to }]);
                setConvIn('');
              }}>{who === 'me' ? 'I said' : 'They said'}</button>
            ))}
          </form>
        </div>
      )}

      {mode === 'phrases' && (
        <div>
          <div className="mb-3 max-w-xs">{selector(target === 'en' ? 'hi' : target, setTarget, 'Phrase language')}</div>
          <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
            {phrases.map((p) => (
              <li key={p.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-sm text-muted">{p.english}</p><p className="text-lg font-semibold">{p.text ?? '—'}</p>{p.phonetic && <p className="text-sm italic text-ink-3">{p.phonetic}</p>}</div>
                {p.text && canSpeak() && <button className="btn-outline btn-sm self-start" onClick={() => speak(p.text, locale(p.language_code))}><Volume2 className="h-4 w-4" /> Listen</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
