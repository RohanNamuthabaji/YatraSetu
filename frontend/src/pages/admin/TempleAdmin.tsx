import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Upload } from 'lucide-react';
import { EmptyState, ErrorState, Field, Notice, PageHeader, Spinner, Tabs, VerificationBadge, useToast } from '../../components/ui';
import { api, assetUrl } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { cx, fmtDate, fmtTime, sentence } from '../../lib/utils';
import { AnnouncementsManager, FestivalsManager, LostFoundQueue, ReportsList } from './shared';

type Tab = 'overview' | 'info' | 'timings' | 'rules' | 'facilities' | 'photos' | 'announcements' | 'festivals' | 'reports' | 'lostfound' | 'submissions';
const FAC = ['PARKING', 'RESTROOM', 'DRINKING_WATER', 'WHEELCHAIR', 'CLOAKROOM', 'PRASADAM', 'MEDICAL', 'WAITING_AREA', 'ELDER_ASSIST', 'LOCKER'];

export default function TempleAdmin() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const temples = useApi<{ temples: any[] }>('/admin/temples');
  const [templeId, setTempleId] = useState<number | null>(null);
  const tab = (sp.get('tab') as Tab) ?? 'overview';
  const setTab = (t: Tab) => setSp({ tab: t }, { replace: true });
  useEffect(() => { if (!templeId && temples.data?.temples[0]) setTempleId(temples.data.temples[0].id); }, [temples.data, templeId]);
  const detail = useApi<any>(templeId ? `/admin/temples/${templeId}` : null, [templeId]);

  if (temples.loading) return <Spinner />;
  if (temples.error) return <ErrorState error={temples.error} onRetry={temples.reload} />;
  if (!temples.data?.temples.length) return <EmptyState title="No temples are assigned to your account">Ask a application super administrator to assign your temple.</EmptyState>;
  const d = detail.data;
  const reloadAll = () => { detail.reload(); temples.reload(); };

  return (
    <div>
      <PageHeader title="Temple admin portal" intro={user?.role === 'SUPER_ADMIN' ? 'You are a super admin — every temple is available here.' : 'Manage the temples assigned to your account. Changes to timings, rules, facilities and details are verified by an application administrator before they are published.'}>
        <select className="field w-auto" value={templeId ?? ''} onChange={(e) => setTempleId(Number(e.target.value))} aria-label="Temple">
          {temples.data.temples.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </PageHeader>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'info', label: 'Details' }, { id: 'timings', label: 'Timings' }, { id: 'rules', label: 'Rules' }, { id: 'facilities', label: 'Facilities' },
        { id: 'photos', label: 'Photos' }, { id: 'announcements', label: 'Announcements' }, { id: 'festivals', label: 'Festivals' },
        { id: 'reports', label: 'Reports', count: d?.reports.filter((r: any) => ['OPEN', 'IN_REVIEW'].includes(r.status)).length }, { id: 'lostfound', label: 'Lost & found' },
        { id: 'submissions', label: 'Submissions', count: d?.changeRequests.filter((c: any) => c.status === 'PENDING').length },
      ]} />
      {!d && <Spinner />}
      {d && (
        <>
          {tab === 'overview' && (
            <div className="grid gap-4 md:grid-cols-4">
              {(() => { const t = temples.data!.temples.find((x) => x.id === templeId)!; return [
                ['Status', <VerificationBadge key="v" status={t.verification_status} />], ['Pending submissions', t.pending_changes], ['Open reports', t.open_reports], ['Open lost & found', t.open_cases],
              ].map(([l, v]) => <div key={l as string} className="panel p-4"><div className="text-sm text-muted">{l}</div><div className="mt-1 font-display text-3xl font-semibold">{v}</div></div>); })()}
              <div className="panel p-4 md:col-span-4">
                <p><Link to={`/temples/${d.temple.slug}`} className="underline">View public page</Link> — last updated {fmtDate(d.temple.updated_at)}.</p>
              </div>
            </div>
          )}
          {tab === 'info' && <InfoForm t={d.temple} onDone={reloadAll} />}
          {tab === 'timings' && <ListEditor kind="TIMINGS" templeId={d.temple.id} initial={d.temple.timings.map((x: any) => ({ kind: x.kind, label: x.label, days: x.days, start_time: fmtTime(x.start_time), end_time: fmtTime(x.end_time), notes: x.notes ?? '', status: x.verification_status }))} onDone={reloadAll} />}
          {tab === 'rules' && <ListEditor kind="RULES" templeId={d.temple.id} initial={d.temple.rules.map((x: any) => ({ category: x.category, title: x.title, description: x.description, status: x.verification_status }))} onDone={reloadAll} />}
          {tab === 'facilities' && <FacilitiesForm t={d.temple} onDone={reloadAll} />}
          {tab === 'photos' && <Photos templeId={d.temple.id} images={d.images} onDone={reloadAll} />}
          {tab === 'announcements' && <AnnouncementsManager templeId={d.temple.id} allowGlobal={user?.role === 'SUPER_ADMIN'} />}
          {tab === 'festivals' && <FestivalsManager templeId={d.temple.id} temples={temples.data.temples} />}
          {tab === 'reports' && <ReportsList templeId={d.temple.id} />}
          {tab === 'lostfound' && <LostFoundQueue />}
          {tab === 'submissions' && (
            <ul className="space-y-2">
              {d.changeRequests.length === 0 && <EmptyState title="No submissions yet" />}
              {d.changeRequests.map((c: any) => (
                <li key={c.id} className="panel p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>{c.summary}</strong><span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', c.status === 'APPROVED' ? 'bg-tulsi-soft text-tulsi' : c.status === 'REJECTED' ? 'bg-kumkum-soft text-kumkum' : 'bg-marigold-soft text-marigold-deep')}>{sentence(c.status)}</span></div>
                  <div className="text-sm text-muted">{sentence(c.entity_type)}, submitted by {c.submitted_by_name} on {fmtDate(c.created_at)}{c.reviewed_by_name ? `, reviewed by ${c.reviewed_by_name}` : ''}</div>
                  {c.review_note && <p className="mt-1 text-sm">Reviewer note: {c.review_note}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function SourceFields({ src, setSrc }: { src: { summary: string; source: string; sourceUrl: string }; setSrc: (s: any) => void }) {
  return (
    <div className="grid gap-3 rounded-xl bg-surface p-3 sm:grid-cols-3">
      <Field label="Summary of change"><input className="field" required minLength={3} value={src.summary} onChange={(e) => setSrc({ ...src, summary: e.target.value })} placeholder="e.g. Winter timings" /></Field>
      <Field label="Source"><input className="field" value={src.source} onChange={(e) => setSrc({ ...src, source: e.target.value })} placeholder="e.g. Trust notice dated 1 Dec" /></Field>
      <Field label="Source URL"><input type="url" className="field" value={src.sourceUrl} onChange={(e) => setSrc({ ...src, sourceUrl: e.target.value })} /></Field>
    </div>
  );
}

function useSubmit(templeId: number, onDone: () => void) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const submit = async (entityType: string, payload: any, src: any) => {
    setErr('');
    try {
      await api(`/admin/temples/${templeId}/change-requests`, { body: { entityType, payload, summary: src.summary, source: src.source || null, sourceUrl: src.sourceUrl || null } });
      toast('Submitted for verification');
      onDone();
      return true;
    } catch (e) { setErr((e as Error).message); return false; }
  };
  return { submit, err };
}

function InfoForm({ t, onDone }: { t: any; onDone: () => void }) {
  const { submit, err } = useSubmit(t.id, onDone);
  const fields: [string, string, 'text' | 'area' | 'url'][] = [
    ['name', 'Temple name', 'text'], ['alt_names', 'Other names', 'text'], ['main_deity', 'Main deity', 'text'], ['address', 'Address', 'text'],
    ['short_description', 'Short description', 'area'], ['description', 'Description', 'area'], ['history', 'History', 'area'], ['significance', 'Significance', 'area'],
    ['architecture', 'Architecture', 'area'], ['traditions', 'Traditions and customs', 'area'], ['transport_info', 'How to reach', 'area'], ['best_time_to_visit', 'Best time to visit', 'text'],
    ['official_website', 'Official website', 'url'], ['official_phone', 'Official phone', 'text'], ['official_email', 'Official email', 'text'],
  ];
  const [v, setV] = useState<Record<string, any>>(() => Object.fromEntries([...fields.map(([k]) => [k, t[k] ?? '']), ['wheelchair_access', t.wheelchair_access], ['elderly_friendly', t.elderly_friendly], ['typical_visit_minutes', t.typical_visit_minutes]]));
  const [src, setSrc] = useState({ summary: 'Updated temple details', source: '', sourceUrl: '' });
  return (
    <form className="max-w-4xl space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const changed: Record<string, any> = {};
      for (const [k, val] of Object.entries(v)) {
        const orig = t[k] ?? '';
        if (String(val) !== String(orig)) changed[k] = val === '' ? null : k === 'typical_visit_minutes' ? Number(val) : val;
      }
      if (!Object.keys(changed).length) return;
      submit('TEMPLE_INFO', changed, src);
    }}>
      <Notice>Only changed fields are submitted. They are published after YatraSetu verifies them.</Notice>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([k, l, type]) => (
          <div key={k} className={type === 'area' ? 'sm:col-span-2' : ''}>
            <Field label={l}>{type === 'area' ? <textarea className="field min-h-20" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input type={type === 'url' ? 'url' : 'text'} className="field" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</Field>
          </div>
        ))}
        <Field label="Wheelchair access"><select className="field" value={v.wheelchair_access} onChange={(e) => setV({ ...v, wheelchair_access: e.target.value })}>{['YES', 'PARTIAL', 'NO', 'UNKNOWN'].map((x) => <option key={x} value={x}>{sentence(x)}</option>)}</select></Field>
        <Field label="Typical visit (minutes)"><input type="number" min={10} className="field" value={v.typical_visit_minutes} onChange={(e) => setV({ ...v, typical_visit_minutes: e.target.value })} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.elderly_friendly} onChange={(e) => setV({ ...v, elderly_friendly: e.target.checked })} /> Suitable for elderly visitors</label>
      </div>
      <SourceFields src={src} setSrc={setSrc} />
      {err && <Notice tone="danger">{err}</Notice>}
      <button className="btn-ink">Submit for verification</button>
    </form>
  );
}

function ListEditor({ kind, templeId, initial, onDone }: { kind: 'TIMINGS' | 'RULES'; templeId: number; initial: any[]; onDone: () => void }) {
  const { submit, err } = useSubmit(templeId, onDone);
  const [rows, setRows] = useState<any[]>(initial);
  const [src, setSrc] = useState({ summary: kind === 'TIMINGS' ? 'Updated timings' : 'Updated visitor rules', source: '', sourceUrl: '' });
  const blank = kind === 'TIMINGS' ? { kind: 'GENERAL', label: '', days: 'Daily', start_time: '', end_time: '', notes: '' } : { category: 'OTHER', title: '', description: '' };
  const set = (i: number, patch: any) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <form className="max-w-5xl space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const items = rows.map(({ status: _s, ...r }) => (kind === 'TIMINGS' ? { ...r, start_time: r.start_time || null, end_time: r.end_time || null, notes: r.notes || null } : r));
      submit(kind, { items }, src);
    }}>
      <Notice>Submitting replaces the full list of {kind === 'TIMINGS' ? 'timings' : 'rules'} once approved.</Notice>
      {rows.map((r, i) => (
        <div key={i} className="panel grid gap-2 p-3 md:grid-cols-[repeat(6,minmax(0,1fr))_auto] md:items-end">
          {kind === 'TIMINGS' ? (
            <>
              <Field label="Type"><select className="field" value={r.kind} onChange={(e) => set(i, { kind: e.target.value })}>{['GENERAL', 'DARSHAN', 'POOJA', 'SEVA', 'FESTIVAL'].map((x) => <option key={x} value={x}>{sentence(x)}</option>)}</select></Field>
              <Field label="Label"><input className="field" required value={r.label} onChange={(e) => set(i, { label: e.target.value })} /></Field>
              <Field label="Days"><input className="field" value={r.days} onChange={(e) => set(i, { days: e.target.value })} /></Field>
              <Field label="Opens"><input type="time" className="field" value={r.start_time} onChange={(e) => set(i, { start_time: e.target.value })} /></Field>
              <Field label="Closes"><input type="time" className="field" value={r.end_time} onChange={(e) => set(i, { end_time: e.target.value })} /></Field>
              <Field label="Notes"><input className="field" value={r.notes} onChange={(e) => set(i, { notes: e.target.value })} /></Field>
            </>
          ) : (
            <>
              <Field label="Category"><select className="field" value={r.category} onChange={(e) => set(i, { category: e.target.value })}>{['DRESS_CODE', 'PHOTOGRAPHY', 'MOBILE', 'FOOTWEAR', 'ENTRY', 'OTHER'].map((x) => <option key={x} value={x}>{sentence(x)}</option>)}</select></Field>
              <div className="md:col-span-2"><Field label="Title"><input className="field" required value={r.title} onChange={(e) => set(i, { title: e.target.value })} /></Field></div>
              <div className="md:col-span-3"><Field label="Description"><input className="field" required value={r.description} onChange={(e) => set(i, { description: e.target.value })} /></Field></div>
            </>
          )}
          <div className="flex items-center gap-1">{r.status && <VerificationBadge status={r.status} compact />}<button type="button" className="btn-ghost p-2 hover:text-kumkum" aria-label="Remove row" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></div>
        </div>
      ))}
      <button type="button" className="btn-outline btn-sm" onClick={() => setRows([...rows, blank])}><Plus className="h-4 w-4" /> Add row</button>
      <SourceFields src={src} setSrc={setSrc} />
      {err && <Notice tone="danger">{err}</Notice>}
      <button className="btn-ink" disabled={!rows.length}>Submit for verification</button>
    </form>
  );
}

function FacilitiesForm({ t, onDone }: { t: any; onDone: () => void }) {
  const { submit, err } = useSubmit(t.id, onDone);
  const [rows, setRows] = useState(() => FAC.map((f) => { const x = t.facilities.find((y: any) => y.facility === f); return { facility: f, availability: x?.availability ?? 'UNKNOWN', details: x?.details ?? '', status: x?.verification_status }; }));
  const [src, setSrc] = useState({ summary: 'Updated facilities', source: '', sourceUrl: '' });
  return (
    <form className="max-w-4xl space-y-3" onSubmit={(e) => { e.preventDefault(); submit('FACILITIES', { items: rows.map(({ status: _s, ...r }) => ({ ...r, details: r.details || null })) }, src); }}>
      <div className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
        {rows.map((r, i) => (
          <div key={r.facility} className="grid items-center gap-2 px-4 py-2.5 sm:grid-cols-[180px_200px_1fr_auto]">
            <span className="font-medium">{sentence(r.facility)}</span>
            <select className="field py-1.5" value={r.availability} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, availability: e.target.value } : x)))} aria-label={`${r.facility} availability`}>
              <option value="AVAILABLE">Available</option><option value="NOT_AVAILABLE">Not available</option><option value="UNKNOWN">Unknown</option>
            </select>
            <input className="field py-1.5" value={r.details} placeholder="Details (location, fee…)" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, details: e.target.value } : x)))} aria-label={`${r.facility} details`} />
            {r.status ? <VerificationBadge status={r.status} compact /> : <span />}
          </div>
        ))}
      </div>
      <SourceFields src={src} setSrc={setSrc} />
      {err && <Notice tone="danger">{err}</Notice>}
      <button className="btn-ink">Submit for verification</button>
    </form>
  );
}

function Photos({ templeId, images, onDone }: { templeId: number; images: any[]; onDone: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [credit, setCredit] = useState('');
  const [primary, setPrimary] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {images.length === 0 && <EmptyState title="No photos yet">Until you upload one, visitors see an illustration.</EmptyState>}
        {images.map((i) => (
          <figure key={i.id} className="panel overflow-hidden">
            <img src={assetUrl(i.url)!} alt={i.caption ?? ''} className="aspect-video w-full object-cover" />
            <figcaption className="flex items-center justify-between gap-2 p-2 text-sm"><span>{i.caption ?? 'No caption'}{i.is_primary && <strong> (cover)</strong>}</span>
              <button className="btn-ghost p-1.5 hover:text-kumkum" aria-label="Delete photo" onClick={async () => { await api(`/admin/temples/${templeId}/images/${i.id}`, { method: 'DELETE' }); toast('Photo deleted'); onDone(); }}><Trash2 className="h-4 w-4" /></button>
            </figcaption>
          </figure>
        ))}
      </div>
      <form className="panel h-fit space-y-3 p-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!file) return;
        setBusy(true);
        const fd = new FormData();
        fd.append('image', file); fd.append('caption', caption); fd.append('credit', credit); fd.append('isPrimary', String(primary));
        try { await api(`/admin/temples/${templeId}/images`, { form: fd }); toast('Photo uploaded'); setFile(null); setCaption(''); onDone(); } catch (ex) { toast((ex as Error).message, 'error'); } finally { setBusy(false); }
      }}>
        <h3 className="text-lg">Upload a photo</h3>
        <input type="file" accept="image/jpeg,image/png,image/webp" className="field" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Photo file" />
        <Field label="Caption"><input className="field" value={caption} onChange={(e) => setCaption(e.target.value)} /></Field>
        <Field label="Photographer / credit"><input className="field" value={credit} onChange={(e) => setCredit(e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} /> Use as cover photo</label>
        <p className="text-xs text-muted">Only upload photos you own or have permission to publish. JPEG/PNG/WebP, max 5 MB.</p>
        <button className="btn-ink w-full" disabled={!file || busy}><Upload className="h-4 w-4" /> Upload</button>
      </form>
    </div>
  );
}
