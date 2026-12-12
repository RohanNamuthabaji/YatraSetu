import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, Trash2, WifiOff, XCircle } from 'lucide-react';
import { usePhraseLanguages } from '../components/Phrase';
import { EmptyState, Notice, PageHeader, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useOnline } from '../lib/hooks';
import { fmtDate, offline, type OfflineEntry } from '../lib/utils';

const NEEDS_NET = [
  ['Works offline after download', ['Downloaded temple profiles, rules and timings', 'Downloaded itineraries', 'Phrasebook for your chosen language', 'Emergency numbers and safety guidance', 'Pages you have recently opened (cached)']],
  ['Needs internet', ['Yatra AI', 'Free-text translation and Scan & Understand', 'Maps, nearby services and routes', 'Saving changes, reviews, reports and lost & found cases', 'Live festival updates and notifications']],
] as const;

export default function Offline() {
  const { user } = useAuth();
  const online = useOnline();
  const toast = useToast();
  const langs = usePhraseLanguages();
  const [entries, setEntries] = useState<OfflineEntry[]>([]);
  const [lang, setLang] = useState(user?.phrase_language ?? 'hi');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<OfflineEntry | null>(null);
  const refresh = () => offline.list().then(setEntries);
  useEffect(() => { refresh(); }, []);

  const downloadEssentials = async () => {
    setBusy(true);
    try {
      const b = await api(`/guides/offline-bundle?lang=${lang}`);
      await offline.save('bundle', lang, `Essentials — ${langs.find((l) => l.code === lang)?.name ?? lang}`, b);
      toast('Essentials downloaded');
      refresh();
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  const downloadSaved = async () => {
    setBusy(true);
    try {
      const d = await api('/me/dashboard');
      for (const t of d.savedTemples) { const full = await api(`/temples/${t.slug}`); await offline.save('temple', t.slug, t.name, { temple: full.temple, directions: full.directions }); }
      for (const it of d.itineraries) { const full = await api(`/itineraries/${it.id}`); await offline.save('itinerary', it.id, it.title, full); }
      toast(`Downloaded ${d.savedTemples.length} temples and ${d.itineraries.length} itineraries`);
      refresh();
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Offline Yatra mode" intro="Download what you need before you lose signal — in hill shrines, crowded festivals or on trains." />
      {!online && <Notice tone="warn" className="mb-5"><WifiOff className="mr-1 inline h-4 w-4" /> You are offline. Everything below that you downloaded still works.</Notice>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="text-xl">Download essentials</h2>
          <p className="text-[15px] text-muted">Phrasebook, emergency numbers and safety guidance.</p>
          <div className="mt-3 flex gap-2">
            <select className="field w-auto" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Phrase language">
              {langs.filter((l) => l.has_phrasebook).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
            <button className="btn-primary" onClick={downloadEssentials} disabled={busy || !online}><Download className="h-4 w-4" /> Download</button>
          </div>
          {user && <button className="btn-outline mt-3 w-full" onClick={downloadSaved} disabled={busy || !online}><Download className="h-4 w-4" /> Download my saved temples and itineraries</button>}
          <p className="mt-3 text-sm text-muted">You can also tap “Offline” on any temple or itinerary page.</p>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {NEEDS_NET.map(([title, items], i) => (
            <div key={title} className="panel p-4">
              <h2 className="flex items-center gap-1.5 text-lg">{i === 0 ? <CheckCircle2 className="h-5 w-5 text-tulsi" /> : <XCircle className="h-5 w-5 text-kumkum" />} {title}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink-2">{items.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </section>
      </div>

      <section className="mt-10">
        <h2 className="text-2xl">On this device</h2>
        {entries.length === 0 && <EmptyState title="Nothing downloaded yet">Download essentials above, or save a temple for offline use from its page.</EmptyState>}
        <ul className="mt-3 divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {entries.map((e) => (
            <li key={e.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <div className="font-semibold">{e.title}</div>
                <div className="text-sm text-muted">{e.kind === 'temple' ? 'Temple profile' : e.kind === 'itinerary' ? 'Itinerary' : 'Essentials pack'}, saved {fmtDate(e.savedAt)}</div>
              </div>
              <div className="flex gap-1">
                {e.kind === 'temple' && <Link className="btn-outline btn-sm" to={`/temples/${e.key.split(':')[2]}`}>Open</Link>}
                {e.kind === 'itinerary' && !e.key.includes('shared-') && <Link className="btn-outline btn-sm" to={`/plan/${e.key.split(':')[2]}`}>Open</Link>}
                {e.kind === 'bundle' && <button className="btn-outline btn-sm" onClick={() => setOpen(open?.key === e.key ? null : e)}>{open?.key === e.key ? 'Hide' : 'Open'}</button>}
                <button className="btn-ghost btn-sm" aria-label={`Remove ${e.title}`} onClick={async () => { await offline.remove(e.kind, e.key.split(':').slice(2).join(':')); refresh(); }}><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
        {open && open.kind === 'bundle' && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="panel p-4">
              <h3 className="text-lg">Emergency numbers</h3>
              <ul className="mt-2 space-y-1">{open.data.emergency.map((c: any) => <li key={c.name} className="flex justify-between gap-2"><span>{c.name}</span><a className="font-semibold" href={`tel:${c.number.split('/')[0].replace(/[^\d]/g, '')}`}>{c.number}</a></li>)}</ul>
            </section>
            <section className="panel p-4">
              <h3 className="text-lg">Phrases</h3>
              <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto">{open.data.phrases.map((p: any) => <li key={p.id}><div className="text-sm text-muted">{p.english}</div><div className="text-lg font-semibold">{p.text}</div><div className="text-sm italic text-ink-3">{p.phonetic}</div></li>)}</ul>
            </section>
            <section className="panel p-4 lg:col-span-2">
              <h3 className="text-lg">Safety guidance</h3>
              {open.data.guides.map((g: any) => <div key={g.slug} className="mt-3"><strong>{g.title}</strong><ul className="list-disc pl-5 text-[15px]">{g.points.map((p: string) => <li key={p}>{p}</li>)}</ul></div>)}
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
