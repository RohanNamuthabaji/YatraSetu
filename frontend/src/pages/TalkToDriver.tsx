import { useEffect, useState } from 'react';
import { BedDouble, Car, CarTaxiFront, Cross, Landmark, ShieldUser, Store, UtensilsCrossed } from 'lucide-react';
import { PhraseCard, usePhraseLanguages, type PhraseData } from '../components/Phrase';
import { ErrorState, Notice, PageHeader, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/utils';

const AUDIENCES = [
  { id: 'AUTO_DRIVER', label: 'Auto driver', icon: Car },
  { id: 'TAXI_DRIVER', label: 'Taxi driver', icon: CarTaxiFront },
  { id: 'HOTEL', label: 'Hotel reception', icon: BedDouble },
  { id: 'RESTAURANT', label: 'Restaurant staff', icon: UtensilsCrossed },
  { id: 'SHOPKEEPER', label: 'Shopkeeper', icon: Store },
  { id: 'TEMPLE_STAFF', label: 'Temple staff', icon: Landmark },
  { id: 'POLICE', label: 'Police officer', icon: ShieldUser },
  { id: 'HOSPITAL', label: 'Hospital staff', icon: Cross },
];

export default function TalkToDriver() {
  const { user } = useAuth();
  const langs = usePhraseLanguages();
  const [audience, setAudience] = useState('AUTO_DRIVER');
  const [lang, setLang] = useState(user?.phrase_language ?? 'hi');
  const [phrases, setPhrases] = useState<PhraseData[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [custom, setCustom] = useState('');
  const [customResult, setCustomResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const language = langs.find((l) => l.code === lang);

  useEffect(() => {
    setPhrases(null);
    setError(null);
    api(`/language/phrases?lang=${lang}&audience=${audience}`).then((r) => setPhrases(r.phrases)).catch(setError);
  }, [lang, audience]);

  return (
    <div>
      <PageHeader title="Talk to Driver" intro="Pick who you’re talking to, choose their language, then tap a phrase to hear it or show it full screen." />

      <section aria-labelledby="who">
        <h2 id="who" className="mb-2 text-lg">Who are you talking to?</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {AUDIENCES.map((a) => (
            <button key={a.id} onClick={() => setAudience(a.id)} aria-pressed={audience === a.id}
              className={cx('flex items-center gap-2.5 rounded-xl border px-3 py-3 text-left text-[15px] font-medium', audience === a.id ? 'border-ink bg-ink text-white' : 'border-stone bg-white hover:border-ink-3')}>
              <a.icon className={cx('h-5 w-5', audience === a.id ? 'text-marigold' : 'text-ink-3')} /> {a.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-6" aria-labelledby="lang">
        <h2 id="lang" className="mb-2 text-lg">Their language</h2>
        <div className="flex flex-wrap gap-2">
          {langs.filter((l) => l.has_phrasebook).map((l) => (
            <button key={l.code} className={cx('chip text-[15px]', lang === l.code && 'chip-on')} onClick={() => setLang(l.code)} aria-pressed={lang === l.code}>
              {l.name} <span lang={l.code} className={lang === l.code ? 'text-white/80' : 'text-muted'}>{l.native_name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg">Common phrases</h2>
        {!phrases && !error && <Spinner />}
        {error && <ErrorState error={error} />}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {phrases?.map((p) => <PhraseCard key={p.id} phrase={{ ...p, language_code: lang }} locale={language?.tts_locale} />)}
        </div>
        <p className="mt-3 text-sm text-muted">Phrasebook translations have not yet been reviewed by native speakers. Pronunciations are approximate. Audio uses your device’s voices, which may not include every Indian language.</p>
      </section>

      <section className="mt-10 max-w-2xl">
        <h2 className="text-lg">Say something else</h2>
        <form className="mt-2 flex gap-2" onSubmit={async (e) => {
          e.preventDefault();
          if (!custom.trim()) return;
          setBusy(true);
          try { setCustomResult(await api('/language/translate', { body: { text: custom.trim(), source: 'en', target: lang } })); } catch (er) { setCustomResult({ error: (er as Error).message }); } finally { setBusy(false); }
        }}>
          <input className="field flex-1" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Type your own sentence in English" aria-label="Your sentence" />
          <button className="btn-ink" disabled={busy}>Translate</button>
        </form>
        {customResult?.error && <Notice tone="danger" className="mt-3">{customResult.error}</Notice>}
        {customResult && !customResult.error && (
          <div className="mt-3">
            {customResult.translatedText
              ? <PhraseCard large phrase={{ english: custom, text: customResult.translatedText, phonetic: customResult.pronunciation, language_code: lang }} locale={language?.tts_locale} />
              : <Notice tone="warn">{customResult.notice}</Notice>}
            {customResult.translatedText && customResult.notice && <p className="mt-1 text-xs text-muted">{customResult.notice}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
