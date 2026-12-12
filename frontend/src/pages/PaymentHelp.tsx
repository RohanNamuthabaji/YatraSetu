import { useEffect, useState } from 'react';
import { LocateFixed, Navigation } from 'lucide-react';
import { PhraseCard, usePhraseLanguages } from '../components/Phrase';
import { Notice, PageHeader, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { useApi, useGeolocation } from '../lib/hooks';
import { cx } from '../lib/utils';

export function PhraseSection({ category, title }: { category: string; title: string }) {
  const langs = usePhraseLanguages();
  const [lang, setLang] = useState('hi');
  const [phrases, setPhrases] = useState<any[] | null>(null);
  useEffect(() => { setPhrases(null); api(`/language/phrases?lang=${lang}&category=${category}`).then((r) => setPhrases(r.phrases)); }, [lang, category]);
  const language = langs.find((l) => l.code === lang);
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-2xl">{title}</h2>
        <div className="flex flex-wrap gap-1.5">
          {langs.filter((l) => l.has_phrasebook).map((l) => <button key={l.code} className={cx('chip text-sm', lang === l.code && 'chip-on')} onClick={() => setLang(l.code)}>{l.name}</button>)}
        </div>
      </div>
      {!phrases && <Spinner />}
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {phrases?.map((p) => <PhraseCard key={p.id} phrase={{ ...p, language_code: lang }} locale={language?.tts_locale} />)}
      </div>
    </section>
  );
}

export default function PaymentHelp() {
  const guides = useApi<{ guides: any[] }>('/guides?category=PAYMENT');
  const geo = useGeolocation();
  const [atms, setAtms] = useState<any>(null);
  useEffect(() => {
    if (geo.pos) api(`/maps/nearby?lat=${geo.pos.lat}&lng=${geo.pos.lng}&category=ATM&radiusM=2000`).then(setAtms).catch((e) => setAtms({ error: e.message }));
  }, [geo.pos]);
  const places = [...(atms?.curated ?? []), ...(atms?.live ?? [])];
  return (
    <div className="space-y-10">
      <PageHeader title="Paying in India" intro="How UPI, cash and cards work for visitors, with phrases to ask how someone accepts payment." />
      <Notice>This application explains payment methods only. It does not process payments, store card details or take donations.</Notice>
      <div className="grid gap-4 md:grid-cols-2">
        {guides.data?.guides.map((g) => (
          <article key={g.slug} className="panel p-5">
            <h2 className="text-xl">{g.title}</h2>
            <p className="text-muted">{g.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">{g.points.map((p: string) => <li key={p}>{p}</li>)}</ul>
          </article>
        ))}
      </div>
      <section className="panel p-5">
        <h2 className="text-2xl">Find an ATM</h2>
        {!geo.pos ? (
          <button className="btn-ink mt-3" onClick={geo.request}><LocateFixed className="h-4 w-4" /> {geo.status === 'asking' ? 'Locating…' : 'Find ATMs near me'}</button>
        ) : !atms ? <Spinner /> : (
          <>
            {atms.liveError && <Notice tone="warn" className="mt-2">{atms.liveError} <a className="underline" href={atms.fallbackSearchUrl} target="_blank" rel="noreferrer">Search on Google Maps</a></Notice>}
            <ul className="mt-2 divide-y divide-stone">
              {places.length === 0 && !atms.liveError && <li className="py-2 text-muted">No ATMs found within 2 km.</li>}
              {places.slice(0, 8).map((p, i) => (
                <li key={i} className="flex items-center justify-between py-2"><span>{p.name} <span className="text-sm text-muted">~{p.distanceKm} km</span></span><a className="btn-outline btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" /></a></li>
              ))}
            </ul>
          </>
        )}
        {geo.status === 'denied' && <p className="mt-2 text-sm text-kumkum">Location permission was denied.</p>}
      </section>
      <PhraseSection category="PAYMENT" title="Payment phrases" />
    </div>
  );
}
