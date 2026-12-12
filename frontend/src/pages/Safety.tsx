import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Copy, LocateFixed, Navigation, Phone, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { PhraseCard, usePhraseLanguages } from '../components/Phrase';
import { ErrorState, Notice, PageHeader, Spinner, VerificationBadge, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useApi, useGeolocation } from '../lib/hooks';
import { copyText, cx } from '../lib/utils';

export default function Safety() {
  const loc = useLocation();
  const contacts = useApi<{ contacts: any[] }>('/safety/emergency-contacts');
  const guides = useApi<{ guides: any[] }>('/guides');
  useEffect(() => {
    if (loc.hash) setTimeout(() => document.querySelector(loc.hash)?.scrollIntoView({ behavior: 'smooth' }), 300);
  }, [loc.hash]);

  return (
    <div>
      <PageHeader title="Emergency and tourist safety" intro="Call for help, find the nearest police or hospital, show a message in the local language, and avoid common scams." />

      <section className="grid gap-4 rounded-[14px] bg-kumkum p-5 text-white md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <h2 className="text-2xl text-white">In an emergency, call 112</h2>
          <p className="text-white/85">India’s single emergency number for police, fire and ambulance. This application cannot call or alert emergency services for you.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="tel:112" className="btn bg-white text-kumkum hover:bg-kumkum-soft"><Phone className="h-4 w-4" /> Call 112</a>
          <a href="tel:1363" className="btn border border-white/60 text-white hover:bg-white/10"><Phone className="h-4 w-4" /> Tourist helpline 1363</a>
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <IAmLost />
        <section>
          <h2 className="text-2xl">Emergency contacts</h2>
          {contacts.loading && <Spinner />}
          {contacts.error && <ErrorState error={contacts.error} onRetry={contacts.reload} />}
          <ul className="mt-3 divide-y divide-stone rounded-[14px] border border-stone bg-white">
            {contacts.data?.contacts.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-semibold">{c.name} <VerificationBadge status={c.verification_status} compact /></div>
                  <p className="text-[15px] text-ink-2">{c.description}</p>
                  <p className="text-xs text-muted">Source: {c.source_url ? <a className="underline" href={c.source_url} target="_blank" rel="noreferrer">{c.source}</a> : c.source}</p>
                </div>
                <a href={`tel:${c.number.split('/')[0].replace(/[^\d+]/g, '')}`} className="btn-outline btn-sm shrink-0 font-display text-base">{c.number}</a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">State and temple-specific help desks appear here only after an administrator verifies them. At large temples, look for the help desk or security office near the main entrance.</p>
        </section>
      </div>

      <OfficialChecker />

      <section id="guides" className="mt-12">
        <h2 className="text-2xl">Avoiding scams and staying safe</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {guides.data?.guides.filter((g) => ['SCAM', 'SAFETY', 'ETIQUETTE', 'ACCESSIBILITY'].includes(g.category)).map((g) => (
            <article key={g.slug} className={cx('panel p-5', g.category === 'SCAM' && 'border-marigold/50')}>
              <h3 className="text-lg">{g.title}</h3>
              <p className="text-[15px] text-muted">{g.summary}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">{g.points.map((p: string) => <li key={p}>{p}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function IAmLost() {
  const geo = useGeolocation();
  const toast = useToast();
  const langs = usePhraseLanguages();
  const [lang, setLang] = useState('hi');
  const [phrase, setPhrase] = useState<any>(null);
  const [cat, setCat] = useState<'POLICE' | 'HOSPITAL'>('POLICE');
  const [nearby, setNearby] = useState<any>(null);
  useEffect(() => {
    api(`/language/phrases?lang=${lang}&category=EMERGENCY`).then((r) => setPhrase(r.phrases.find((p: any) => p.english.startsWith('I am lost')) ?? r.phrases[0]));
  }, [lang]);
  useEffect(() => {
    if (!geo.pos) return;
    setNearby(null);
    api(`/maps/nearby?lat=${geo.pos.lat}&lng=${geo.pos.lng}&category=${cat}&radiusM=5000`).then(setNearby).catch((e) => setNearby({ error: e.message }));
  }, [geo.pos, cat]);
  const mapsLink = geo.pos ? `https://www.google.com/maps?q=${geo.pos.lat},${geo.pos.lng}` : '';
  const places = [...(nearby?.curated ?? []), ...(nearby?.live ?? [])];
  const language = langs.find((l) => l.code === lang);

  return (
    <section>
      <h2 className="text-2xl">I am lost</h2>
      <ol className="mt-3 space-y-4">
        <li className="panel p-4">
          <h3 className="text-lg">1. Share where you are</h3>
          {!geo.pos ? (
            <>
              <p className="text-[15px] text-muted">We only use your location on this device, after you allow it.</p>
              <button className="btn-ink mt-2" onClick={geo.request} disabled={geo.status === 'asking'}><LocateFixed className="h-4 w-4" /> {geo.status === 'asking' ? 'Finding you…' : 'Find my location'}</button>
              {geo.status === 'denied' && <Notice tone="warn" className="mt-2">Location access was denied. Enable it in your browser settings, or describe a nearby landmark to someone.</Notice>}
              {geo.status === 'unavailable' && <Notice tone="warn" className="mt-2">Location is unavailable on this device right now.</Notice>}
            </>
          ) : (
            <div className="mt-1 space-y-2">
              <p className="font-display text-lg">{geo.pos.lat.toFixed(5)}, {geo.pos.lng.toFixed(5)}</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-outline btn-sm" onClick={async () => { await copyText(`I am here: ${mapsLink}`); toast('Location link copied — paste it to your group', 'info'); }}><Copy className="h-4 w-4" /> Copy location link</button>
                <a className="btn-outline btn-sm" href={`https://wa.me/?text=${encodeURIComponent(`I am here: ${mapsLink}`)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
                <a className="btn-outline btn-sm" href={mapsLink} target="_blank" rel="noreferrer">Open in Maps</a>
              </div>
            </div>
          )}
        </li>
        <li className="panel p-4">
          <h3 className="text-lg">2. Show this to someone nearby</h3>
          <select className="field my-2 w-auto" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
            {langs.filter((l) => l.has_phrasebook).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          {phrase && <PhraseCard large phrase={{ ...phrase, language_code: lang }} locale={language?.tts_locale} />}
        </li>
        <li className="panel p-4">
          <h3 className="text-lg">3. Go to the nearest help</h3>
          <div className="my-2 flex gap-2">
            {(['POLICE', 'HOSPITAL'] as const).map((c) => <button key={c} className={cx('chip', cat === c && 'chip-on')} onClick={() => setCat(c)}>{c === 'POLICE' ? 'Police stations' : 'Hospitals'}</button>)}
          </div>
          {!geo.pos && <p className="text-sm text-muted">Share your location first.</p>}
          {geo.pos && !nearby && <Spinner label="Searching nearby" />}
          {nearby?.liveError && <Notice tone="warn">{nearby.liveError} <a className="underline" href={nearby.fallbackSearchUrl} target="_blank" rel="noreferrer">Search on Google Maps</a></Notice>}
          <ul className="divide-y divide-stone">
            {places.slice(0, 6).map((p, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-2 text-[15px]">
                <div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">~{p.distanceKm} km{p.phone ? `, ${p.phone}` : ''}</div></div>
                <a className="btn-outline btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}&travelmode=walking`} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" /> Go</a>
              </li>
            ))}
          </ul>
          {nearby?.notice && <p className="mt-1 text-xs text-muted">{nearby.notice}</p>}
        </li>
      </ol>
    </section>
  );
}

function OfficialChecker() {
  const [value, setValue] = useState('');
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const registry = useApi<{ sources: any[] }>('/safety/registry');
  const V: Record<string, { tone: 'ok' | 'warn' | 'danger' | 'info'; title: string; icon: any }> = {
    LISTED_VERIFIED: { tone: 'ok', title: 'Listed as official and verified', icon: ShieldCheck },
    LISTED_PENDING: { tone: 'info', title: 'Listed as official — awaiting administrator verification', icon: ShieldCheck },
    LOOKALIKE: { tone: 'danger', title: 'Looks similar to an official source, but it is not the same', icon: ShieldAlert },
    NOT_LISTED: { tone: 'warn', title: 'Not in our list of official sources', icon: ShieldQuestion },
    CANNOT_CHECK: { tone: 'warn', title: 'We can’t verify this automatically', icon: ShieldQuestion },
  };
  const v = res ? V[res.verdict] : null;
  return (
    <section id="official" className="mt-12 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <h2 className="text-2xl">Is this official?</h2>
        <p className="mt-1 text-muted">Paste a website, booking or donation link, or a phone number, to compare it with known official sources.</p>
        <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!value.trim()) return; setBusy(true); try { setRes(await api('/safety/is-official', { body: { value: value.trim() } })); } finally { setBusy(false); } }}>
          <input className="field flex-1" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. tirumala-darshan-booking.com or 1800-11-1363" aria-label="Website or phone number" />
          <button className="btn-ink" disabled={busy}>Check</button>
        </form>
        {res && v && (
          <div className="mt-4 space-y-2">
            <Notice tone={v.tone}><strong>{v.title}.</strong> {res.match && <>Matches <strong>{res.match.name}</strong>{res.match.temple_name ? ` (${res.match.temple_name})` : ''}.</>}</Notice>
            {res.similar.length > 0 && <p className="text-[15px]">The official source is: {res.similar.map((s: any) => <strong key={s.value}>{s.value} ({s.name}) </strong>)}</p>}
            {res.flags.length > 0 && <ul className="list-disc space-y-1 pl-5 text-[15px] text-ink-2">{res.flags.map((f: string) => <li key={f}>{f}</li>)}</ul>}
            <p className="text-xs text-muted">{res.disclaimer}</p>
            {['LOOKALIKE', 'NOT_LISTED'].includes(res.verdict) && <p className="text-sm">Lost money to a fake site? Report it at <a className="underline" href="https://cybercrime.gov.in" target="_blank" rel="noreferrer">cybercrime.gov.in</a> or call 1930.</p>}
          </div>
        )}
      </div>
      <div className="panel max-h-96 overflow-y-auto p-4">
        <h3 className="text-lg">Official sources we know</h3>
        <ul className="mt-2 space-y-1.5 text-[15px]">
          {registry.data?.sources.filter((s) => s.kind !== 'HELPLINE').map((s) => (
            <li key={`${s.kind}${s.value}`} className="flex items-start justify-between gap-2">
              <span><span className="font-medium">{s.value}</span> <span className="text-muted">— {s.temple_name ? <Link to={`/temples/${s.temple_slug}`} className="underline">{s.temple_name}</Link> : s.name}</span></span>
              <VerificationBadge status={s.verification_status} compact />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
