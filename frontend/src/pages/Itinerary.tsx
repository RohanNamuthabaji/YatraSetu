import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, Link2, Save, Share2, Trash2 } from 'lucide-react';
import { ItineraryEditor, toPayload, type Item } from '../components/ItineraryEditor';
import { MapView } from '../components/MapView';
import { BackLink, ErrorState, Modal, Notice, Spinner, useToast } from '../components/ui';
import { api } from '../lib/api';
import { copyText, fmtDate, offline } from '../lib/utils';

export default function ItineraryPage({ shared = false }: { shared?: boolean }) {
  const { id, token } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [it, setIt] = useState<any>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [days, setDays] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [offlineCopy, setOfflineCopy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const key = shared ? `shared-${token}` : id!;

  const load = async () => {
    setError(null);
    try {
      const r = await api(shared ? `/itineraries/shared/${token}` : `/itineraries/${id}`);
      setIt(r.itinerary);
      setItems(r.items);
      setDays(r.itinerary.days);
      setDirty(false);
    } catch (e) {
      const saved = await offline.get<any>('itinerary', key);
      if (saved) { setIt(saved.data.itinerary); setItems(saved.data.items); setDays(saved.data.itinerary.days); setOfflineCopy(saved.savedAt); }
      else setError(e as Error);
    }
  };
  useEffect(() => { load(); }, [id, token]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!it) return <Spinner label="Loading itinerary" />;
  const readOnly = shared || !!offlineCopy;
  const shareUrl = it.share_token ? `${window.location.origin}/shared/${it.share_token}` : null;
  const templeStops = items.filter((i: any) => i.item_type === 'TEMPLE' && i.latitude);

  const save = async () => {
    try {
      const r = await api(`/itineraries/${id}`, { method: 'PUT', body: { title: it.title, startDate: it.start_date, notes: it.notes, days, items: toPayload(items) } });
      setIt(r.itinerary); setItems(r.items); setDirty(false); toast('Changes saved');
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const toggleShare = async () => {
    const r = await api(`/itineraries/${id}/share`, { body: { enabled: !it.share_token } });
    setIt({ ...it, share_token: r.shareToken });
    if (r.shareToken) { await copyText(`${window.location.origin}/shared/${r.shareToken}`); toast('Share link created and copied'); } else toast('Sharing turned off');
  };

  return (
    <div>
      {!shared && <BackLink to="/plan">Planner</BackLink>}
      {offlineCopy && <Notice tone="warn" className="mb-4">Offline copy from {fmtDate(offlineCopy)} — read-only until you reconnect.</Notice>}
      {shared && <Notice className="mb-4">A shared itinerary{it.owner ? ` from ${it.owner}` : ''}. <Link to="/plan" className="underline">Plan your own</Link>.</Notice>}

      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex-1">
          {readOnly ? <h1 className="text-3xl md:text-4xl">{it.title}</h1> : (
            <input className="w-full max-w-2xl rounded-lg border border-transparent bg-transparent font-display text-3xl font-semibold hover:border-stone focus:border-ink-3 focus:outline-none md:text-4xl" value={it.title} aria-label="Itinerary name" onChange={(e) => { setIt({ ...it, title: e.target.value }); setDirty(true); }} />
          )}
          <p className="mt-1 text-muted">{it.destination}, {days} days, {it.travellers} traveller{it.travellers > 1 ? 's' : ''}{it.start_date ? `, starting ${fmtDate(it.start_date)}` : ''}</p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 text-sm">Start date <input type="date" className="field w-auto py-1.5" value={it.start_date ?? ''} onChange={(e) => { setIt({ ...it, start_date: e.target.value || null }); setDirty(true); }} /></label>
            <button className="btn-primary" onClick={save} disabled={!dirty}><Save className="h-4 w-4" /> {dirty ? 'Save changes' : 'Saved'}</button>
          </div>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <ItineraryEditor items={items} days={days} readOnly={readOnly} onChange={(i, d) => { setItems(i); setDays(d); setDirty(true); }} />
          {!readOnly && (
            <label className="mt-6 block">
              <span className="label">Trip notes</span>
              <textarea className="field min-h-24" value={it.notes ?? ''} onChange={(e) => { setIt({ ...it, notes: e.target.value }); setDirty(true); }} />
            </label>
          )}
          <p className="mt-4 text-sm text-muted">Distances and travel times are estimates, not live traffic data. Confirm temple timings before each visit.</p>
        </div>
        <aside className="space-y-4">
          {templeStops.length > 0 && <MapView fit className="h-72" route={templeStops.map((s: any) => [s.latitude, s.longitude])} markers={templeStops.map((s: any, i) => ({ id: i, lat: s.latitude, lng: s.longitude, popup: `Day ${s.day_number}: ${s.place_name}` }))} />}
          <div className="panel space-y-2 p-4">
            <button className="btn-outline w-full" onClick={async () => { await offline.save('itinerary', key, it.title, { itinerary: it, items }); toast('Available offline'); }}><Download className="h-4 w-4" /> Download for offline</button>
            {!readOnly && (
              <>
                <button className="btn-outline w-full" onClick={toggleShare}><Share2 className="h-4 w-4" /> {it.share_token ? 'Stop sharing' : 'Create share link'}</button>
                {shareUrl && <button className="btn-ghost btn-sm w-full" onClick={async () => { await copyText(shareUrl); toast('Link copied', 'info'); }}><Link2 className="h-4 w-4" /> Copy link</button>}
                <button className="btn-ghost w-full text-kumkum" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete itinerary</button>
              </>
            )}
          </div>
        </aside>
      </div>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this itinerary?">
        <p className="text-ink-2">“{it.title}” will be removed permanently. Shared links will stop working.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-outline" onClick={() => setConfirmDelete(false)}>Keep it</button>
          <button className="btn-danger" onClick={async () => { await api(`/itineraries/${id}`, { method: 'DELETE' }); await offline.remove('itinerary', key); toast('Itinerary deleted'); nav('/plan'); }}>Delete</button>
        </div>
      </Modal>
    </div>
  );
}
