import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState, Field, Modal, Notice, PageHeader, Spinner, Tabs, VerificationBadge, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { cx, fmtDate, sentence } from '../../lib/utils';
import { AnnouncementsManager, FestivalsManager, LostFoundQueue, ReportsList } from './shared';

type Tab = 'dashboard' | 'verification' | 'temples' | 'geo' | 'users' | 'reports' | 'reviews' | 'lostfound' | 'festivals' | 'announcements' | 'activity';

export default function SuperAdmin() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) ?? 'dashboard';
  const temples = useApi<{ temples: any[] }>('/super-admin/temples');
  return (
    <div>
      <PageHeader title="Super admin" intro="Platform-wide management, verification and analytics. Every action here is permission-checked on the server." />
      <Tabs<Tab> value={tab} onChange={(t) => setSp({ tab: t }, { replace: true })} tabs={[
        { id: 'dashboard', label: 'Analytics' }, { id: 'verification', label: 'Verification' }, { id: 'temples', label: 'Temples' }, { id: 'geo', label: 'States & cities' },
        { id: 'users', label: 'Users & admins' }, { id: 'reports', label: 'User reports' }, { id: 'reviews', label: 'Reviews' }, { id: 'lostfound', label: 'Lost & found' },
        { id: 'festivals', label: 'Festivals' }, { id: 'announcements', label: 'Announcements' }, { id: 'activity', label: 'Activity' },
      ]} />
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'verification' && <Verification />}
      {tab === 'temples' && <Temples list={temples} />}
      {tab === 'geo' && <Geo />}
      {tab === 'users' && <Users temples={temples.data?.temples ?? []} />}
      {tab === 'reports' && <ReportsList superAdmin />}
      {tab === 'reviews' && <Reviews />}
      {tab === 'lostfound' && <LostFoundQueue />}
      {tab === 'festivals' && <FestivalsManager templeId={null} temples={temples.data?.temples ?? []} />}
      {tab === 'announcements' && <AnnouncementsManager templeId={null} allowGlobal />}
      {tab === 'activity' && <Activity />}
    </div>
  );
}

function Bars({ rows, label, value }: { rows: any[]; label: string; value: string }) {
  const max = Math.max(1, ...rows.map((r) => Number(r[value])));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r[label]} className="grid grid-cols-[140px_1fr_40px] items-center gap-2 text-sm">
          <span className="truncate" title={r[label]}>{sentence(String(r[label] ?? '—'))}</span>
          <span className="h-3 rounded bg-surface"><span className="block h-3 rounded bg-ink-3" style={{ width: `${(Number(r[value]) / max) * 100}%` }} /></span>
          <span className="text-right tabular-nums">{r[value]}</span>
        </li>
      ))}
    </ul>
  );
}

function Dashboard() {
  const { data, error, loading, reload } = useApi<any>('/super-admin/stats');
  if (loading) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const t = data.totals;
  const maxDay = Math.max(1, ...data.daily.map((d: any) => d.events));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        {[['Users', t.users], ['Temples', t.temples], ['Verified temples', t.verified_temples], ['States / cities', `${t.states} / ${t.cities}`], ['Itineraries', t.itineraries], ['Festivals', t.festivals],
          ['Pending verifications', t.pending_changes], ['Open reports', t.open_reports], ['Open lost & found', t.open_cases], ['Reviews', t.reviews], ['AI questions (7 days)', t.ai_questions_7d]].map(([l, v]) => (
          <div key={l as string} className="panel p-4"><div className="text-sm text-muted">{l}</div><div className="font-display text-2xl font-semibold tabular-nums">{v}</div></div>
        ))}
      </div>
      <section className="panel p-5">
        <h2 className="text-lg">Activity, last 14 days</h2>
        <div className="mt-4 flex h-40 items-end gap-1.5" role="img" aria-label="Daily activity bar chart">
          {data.daily.map((d: any) => (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] tabular-nums text-muted">{d.events}</span>
              <div className="w-full rounded-t bg-marigold" style={{ height: `${(d.events / maxDay) * 120}px` }} title={`${d.day}: ${d.events} events, ${d.active_users} active users`} />
              <span className="text-[10px] text-muted">{d.day.slice(8)}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="panel p-5"><h2 className="mb-3 text-lg">Most viewed temples</h2><Bars rows={data.topTemples} label="name" value="view_count" /></section>
        <section className="panel p-5"><h2 className="mb-3 text-lg">Top searches</h2>{data.topSearches.length ? <Bars rows={data.topSearches} label="term" value="count" /> : <p className="text-muted">No searches yet.</p>}</section>
        <section className="panel p-5"><h2 className="mb-3 text-lg">Actions (30 days)</h2><Bars rows={data.actions} label="action" value="count" /></section>
        <section className="panel p-5"><h2 className="mb-3 text-lg">Users by role</h2><Bars rows={data.byRole} label="role" value="count" /></section>
        <section className="panel p-5"><h2 className="mb-3 text-lg">Lost & found by status</h2><Bars rows={data.lfByStatus} label="status" value="count" /></section>
      </div>
      <p className="text-xs text-muted">Seeded activity is marked as demo data in the database.</p>
    </div>
  );
}

function PayloadView({ cr }: { cr: any }) {
  if (cr.entity_type === 'TEMPLE_INFO') return <dl className="grid grid-cols-[160px_1fr] gap-1 text-sm">{Object.entries(cr.payload).map(([k, v]) => <Fragment key={k}><dt className="text-muted">{sentence(k)}</dt><dd>{String(v)}</dd></Fragment>)}</dl>;
  return (
    <ul className="space-y-1 text-sm">
      {cr.payload.items.map((i: any, idx: number) => (
        <li key={idx}>{cr.entity_type === 'TIMINGS' ? `${i.label} (${sentence(i.kind)}): ${i.days ?? 'Daily'} ${i.start_time ?? ''}–${i.end_time ?? ''} ${i.notes ?? ''}` : cr.entity_type === 'RULES' ? `${sentence(i.category)} — ${i.title}: ${i.description}` : `${sentence(i.facility)}: ${sentence(i.availability)} ${i.details ?? ''}`}</li>
      ))}
    </ul>
  );
}

function Verification() {
  const toast = useToast();
  const list = useApi<{ changeRequests: any[] }>('/admin/change-requests');
  const events = useApi<{ events: any[] }>('/super-admin/verification-events');
  const [reject, setReject] = useState<any>(null);
  const [note, setNote] = useState('');
  const pending = list.data?.changeRequests.filter((c) => c.status === 'PENDING') ?? [];
  const reviewed = list.data?.changeRequests.filter((c) => c.status !== 'PENDING') ?? [];
  return (
    <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
      <div>
        <h2 className="mb-2 text-xl">Pending submissions</h2>
        {list.loading && <Spinner />}
        {pending.length === 0 && !list.loading && <EmptyState title="Nothing waiting for review" />}
        <ul className="space-y-3">
          {pending.map((c) => (
            <li key={c.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong>{c.summary}</strong><Link to={`/temples/${c.temple_slug}`} className="text-sm underline">{c.temple_name}</Link></div>
              <p className="text-sm text-muted">{sentence(c.entity_type)}, by {c.submitted_by_name}, {fmtDate(c.created_at)}. Source: {c.source ?? 'not given'}{c.source_url && <> — <a className="underline" href={c.source_url} target="_blank" rel="noreferrer">link</a></>}</p>
              <div className="mt-2 rounded-lg bg-surface p-3"><PayloadView cr={c} /></div>
              {!c.source && <Notice tone="warn" className="mt-2">No source supplied — consider approving as “Recently updated” rather than “Verified”.</Notice>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-primary btn-sm" onClick={async () => { await api(`/super-admin/change-requests/${c.id}/approve`, { body: { markAs: 'VERIFIED_OFFICIAL' } }); toast('Approved as verified'); list.reload(); events.reload(); }}>Approve as verified</button>
                <button className="btn-outline btn-sm" onClick={async () => { await api(`/super-admin/change-requests/${c.id}/approve`, { body: { markAs: 'RECENTLY_UPDATED' } }); toast('Approved as recently updated'); list.reload(); events.reload(); }}>Approve as recently updated</button>
                <button className="btn-ghost btn-sm text-kumkum" onClick={() => { setReject(c); setNote(''); }}>Reject</button>
              </div>
            </li>
          ))}
        </ul>
        {reviewed.length > 0 && (
          <>
            <h2 className="mb-2 mt-8 text-xl">Reviewed</h2>
            <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white text-[15px]">
              {reviewed.slice(0, 20).map((c) => <li key={c.id} className="flex justify-between gap-2 px-4 py-2"><span>{c.temple_name}: {c.summary}</span><span className={cx('text-sm', c.status === 'APPROVED' ? 'text-tulsi' : 'text-kumkum')}>{sentence(c.status)}</span></li>)}
            </ul>
          </>
        )}
      </div>
      <div>
        <h2 className="mb-2 text-xl">Verification log</h2>
        <ul className="max-h-[600px] space-y-2 overflow-y-auto">
          {events.data?.events.map((e) => (
            <li key={e.id} className="rounded-lg border border-stone bg-white p-3 text-sm">
              <div className="flex justify-between gap-2"><strong>{sentence(e.action)}</strong><span className="text-muted">{fmtDate(e.created_at)}</span></div>
              <div className="text-muted">{e.temple_name}, {sentence(e.entity_type)}{e.status_to ? `: ${sentence(e.status_from ?? '—')} → ${sentence(e.status_to)}` : ''}{e.actor_name ? `, by ${e.actor_name}` : ''}</div>
              {e.note && <div>{e.note}</div>}
            </li>
          ))}
        </ul>
      </div>
      <Modal open={!!reject} onClose={() => setReject(null)} title="Reject submission">
        <Field label="Reason (sent to the temple admin)"><textarea className="field min-h-24" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <button className="btn-danger mt-3 w-full" disabled={note.trim().length < 3} onClick={async () => { await api(`/super-admin/change-requests/${reject.id}/reject`, { body: { note } }); setReject(null); toast('Submission rejected'); list.reload(); events.reload(); }}>Reject</button>
      </Modal>
    </div>
  );
}

function Temples({ list }: { list: ReturnType<typeof useApi<{ temples: any[] }>> }) {
  const toast = useToast();
  const cities = useApi<{ cities: any[] }>('/geo/cities');
  const [edit, setEdit] = useState<any>(null);
  const [verify, setVerify] = useState<any>(null);
  const [q, setQ] = useState('');
  const rows = (list.data?.temples ?? []).filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()));
  const openEdit = async (id?: number) => {
    if (!id) return setEdit({ name: '', cityId: cities.data?.cities[0]?.id, mainDeity: '', deityTags: '', latitude: '', longitude: '', shortDescription: '', description: '', history: '', address: '', officialWebsite: '', artStyle: 'north', isPublished: true, isDemo: false, infoSource: '' });
    const r = await api(`/admin/temples/${id}`);
    const t = r.temple;
    setEdit({ id, name: t.name, cityId: t.city_id, mainDeity: t.main_deity, deityTags: t.deity_tags.join(', '), latitude: t.latitude, longitude: t.longitude, shortDescription: t.short_description, description: t.description ?? '', history: t.history ?? '', address: t.address ?? '', officialWebsite: t.official_website ?? '', artStyle: t.art_style, isPublished: t.is_published, isDemo: t.is_demo, infoSource: t.info_source ?? '' });
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter temples" aria-label="Filter temples" />
        <button className="btn-primary" onClick={() => openEdit()}><Plus className="h-4 w-4" /> Add temple</button>
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-stone bg-white">
        <table className="w-full text-left text-[15px]">
          <thead className="bg-surface text-sm text-muted"><tr><th className="px-3 py-2">Temple</th><th className="px-3 py-2">Location</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Admins</th><th className="px-3 py-2" /></tr></thead>
          <tbody className="divide-y divide-stone">
            {rows.map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2"><Link to={`/temples/${t.slug}`} className="font-medium hover:underline">{t.name}</Link>{!t.is_published && <span className="ml-1 text-xs text-kumkum">(unpublished)</span>}</td>
                <td className="px-3 py-2 text-muted">{t.city_name}, {t.state_name}</td>
                <td className="px-3 py-2"><VerificationBadge status={t.verification_status} /></td>
                <td className="px-3 py-2">{t.admin_count}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button className="btn-ghost btn-sm" onClick={() => setVerify({ id: t.id, name: t.name, status: t.verification_status, source: '', sourceUrl: '', cascade: true })}>Verification</button>
                  <button className="btn-ghost btn-sm" onClick={() => openEdit(t.id)}>Edit</button>
                  <button className="btn-ghost btn-sm text-kumkum" onClick={async () => { if (!confirm(`Delete ${t.name}? This removes its timings, rules and reviews.`)) return; await api(`/super-admin/temples/${t.id}`, { method: 'DELETE' }); toast('Temple deleted'); list.reload(); }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Modal open wide onClose={() => setEdit(null)} title={edit.id ? 'Edit temple' : 'Add temple'}>
          <TempleForm value={edit} cities={cities.data?.cities ?? []} onSaved={() => { setEdit(null); toast('Temple saved'); list.reload(); }} />
        </Modal>
      )}
      {verify && (
        <Modal open onClose={() => setVerify(null)} title={`Verification — ${verify.name}`}>
          <div className="space-y-3">
            <Field label="Status"><select className="field" value={verify.status} onChange={(e) => setVerify({ ...verify, status: e.target.value })}>{['VERIFIED_OFFICIAL', 'RECENTLY_UPDATED', 'PENDING_VERIFICATION', 'REPORTED_OUTDATED'].map((s) => <option key={s} value={s}>{sentence(s)}</option>)}</select></Field>
            <Field label="Source checked"><input className="field" value={verify.source} onChange={(e) => setVerify({ ...verify, source: e.target.value })} placeholder="e.g. Official temple website" /></Field>
            <Field label="Source URL"><input type="url" className="field" value={verify.sourceUrl} onChange={(e) => setVerify({ ...verify, sourceUrl: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verify.cascade} onChange={(e) => setVerify({ ...verify, cascade: e.target.checked })} /> Apply to all timings, rules and facilities too</label>
            {verify.status === 'VERIFIED_OFFICIAL' && !verify.source && <Notice tone="warn">Record the official source you checked before marking as verified.</Notice>}
            <button className="btn-ink w-full" disabled={verify.status === 'VERIFIED_OFFICIAL' && !verify.source} onClick={async () => { await api(`/super-admin/verification/TEMPLE/${verify.id}`, { method: 'PATCH', body: { status: verify.status, source: verify.source || null, sourceUrl: verify.sourceUrl || null, cascade: verify.cascade } }); setVerify(null); toast('Verification updated'); list.reload(); }}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TempleForm({ value, cities, onSaved }: { value: any; cities: any[]; onSaved: () => void }) {
  const [f, setF] = useState(value);
  const [err, setErr] = useState('');
  const s = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      setErr('');
      const body = { ...f, cityId: Number(f.cityId), latitude: Number(f.latitude), longitude: Number(f.longitude), deityTags: String(f.deityTags).split(',').map((x: string) => x.trim()).filter(Boolean), officialWebsite: f.officialWebsite || null };
      delete body.id;
      try { await api(f.id ? `/super-admin/temples/${f.id}` : '/super-admin/temples', { method: f.id ? 'PUT' : 'POST', body }); onSaved(); } catch (ex) { setErr((ex as Error).message); }
    }}>
      <Field label="Name"><input className="field" required value={f.name} onChange={s('name')} /></Field>
      <Field label="City"><select className="field" value={f.cityId} onChange={s('cityId')}>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.state_name}</option>)}</select></Field>
      <Field label="Main deity"><input className="field" required value={f.mainDeity} onChange={s('mainDeity')} /></Field>
      <Field label="Deity tags" hint="Comma-separated, e.g. shiva, jyotirlinga"><input className="field" value={f.deityTags} onChange={s('deityTags')} /></Field>
      <Field label="Latitude"><input type="number" step="any" className="field" required value={f.latitude} onChange={s('latitude')} /></Field>
      <Field label="Longitude"><input type="number" step="any" className="field" required value={f.longitude} onChange={s('longitude')} /></Field>
      <div className="sm:col-span-2"><Field label="Short description"><textarea className="field" required minLength={10} value={f.shortDescription} onChange={s('shortDescription')} /></Field></div>
      <div className="sm:col-span-2"><Field label="Description"><textarea className="field min-h-20" value={f.description} onChange={s('description')} /></Field></div>
      <div className="sm:col-span-2"><Field label="History"><textarea className="field min-h-20" value={f.history} onChange={s('history')} /></Field></div>
      <Field label="Address"><input className="field" value={f.address} onChange={s('address')} /></Field>
      <Field label="Official website"><input type="url" className="field" value={f.officialWebsite} onChange={s('officialWebsite')} /></Field>
      <Field label="Illustration style"><select className="field" value={f.artStyle} onChange={s('artStyle')}>{['north', 'south', 'east', 'hill', 'heritage', 'modern'].map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Information source"><input className="field" value={f.infoSource} onChange={s('infoSource')} /></Field>
      <label className="flex items-center gap-2"><input type="checkbox" checked={f.isPublished} onChange={s('isPublished')} /> Published</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={f.isDemo} onChange={s('isDemo')} /> Mark as demo data</label>
      {err && <Notice tone="danger" className="sm:col-span-2">{err}</Notice>}
      <button className="btn-ink sm:col-span-2">Save temple</button>
    </form>
  );
}

function Geo() {
  const toast = useToast();
  const states = useApi<{ states: any[] }>('/geo/states');
  const cities = useApi<{ cities: any[] }>('/geo/cities');
  const [st, setSt] = useState({ name: '', code: '', kind: 'STATE', region: 'North', description: '' });
  const [ct, setCt] = useState({ stateId: '', name: '', latitude: '', longitude: '' });
  const [err, setErr] = useState('');
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <h2 className="mb-2 text-xl">States and union territories</h2>
        <form className="panel mb-3 grid gap-2 p-3 sm:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await api('/super-admin/states', { body: st }); toast('State added'); setSt({ ...st, name: '', code: '' }); states.reload(); } catch (ex) { setErr((ex as Error).message); } }}>
          <input className="field sm:col-span-2" placeholder="Name" required value={st.name} onChange={(e) => setSt({ ...st, name: e.target.value })} aria-label="State name" />
          <input className="field" placeholder="Code" required maxLength={4} value={st.code} onChange={(e) => setSt({ ...st, code: e.target.value })} aria-label="State code" />
          <select className="field" value={st.kind} onChange={(e) => setSt({ ...st, kind: e.target.value })} aria-label="Kind"><option value="STATE">State</option><option value="UT">UT</option></select>
          <select className="field sm:col-span-2" value={st.region} onChange={(e) => setSt({ ...st, region: e.target.value })} aria-label="Region">{['North', 'South', 'East', 'West', 'Central', 'Northeast'].map((r) => <option key={r}>{r}</option>)}</select>
          <button className="btn-ink sm:col-span-2"><Plus className="h-4 w-4" /> Add state</button>
        </form>
        <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {states.data?.states.map((s) => (
            <li key={s.id} className="flex items-center justify-between px-4 py-2 text-[15px]"><span>{s.name} <span className="text-sm text-muted">{s.code}, {s.region}, {s.city_count} cities</span></span>
              <button className="btn-ghost p-1.5 hover:text-kumkum" aria-label={`Delete ${s.name}`} onClick={async () => { try { await api(`/super-admin/states/${s.id}`, { method: 'DELETE' }); toast('State deleted'); states.reload(); } catch (ex) { toast((ex as Error).message, 'error'); } }}><Trash2 className="h-4 w-4" /></button></li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-xl">Cities</h2>
        <form className="panel mb-3 grid gap-2 p-3 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await api('/super-admin/cities', { body: { stateId: Number(ct.stateId), name: ct.name, latitude: Number(ct.latitude), longitude: Number(ct.longitude) } }); toast('City added'); setCt({ ...ct, name: '', latitude: '', longitude: '' }); cities.reload(); } catch (ex) { setErr((ex as Error).message); } }}>
          <select className="field" required value={ct.stateId} onChange={(e) => setCt({ ...ct, stateId: e.target.value })} aria-label="State"><option value="">State…</option>{states.data?.states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input className="field" placeholder="City name" required value={ct.name} onChange={(e) => setCt({ ...ct, name: e.target.value })} aria-label="City name" />
          <input className="field" type="number" step="any" placeholder="Latitude" required value={ct.latitude} onChange={(e) => setCt({ ...ct, latitude: e.target.value })} aria-label="Latitude" />
          <input className="field" type="number" step="any" placeholder="Longitude" required value={ct.longitude} onChange={(e) => setCt({ ...ct, longitude: e.target.value })} aria-label="Longitude" />
          <button className="btn-ink sm:col-span-2"><Plus className="h-4 w-4" /> Add city</button>
        </form>
        {err && <Notice tone="danger" className="mb-3">{err}</Notice>}
        <ul className="max-h-[480px] divide-y divide-stone overflow-y-auto rounded-[14px] border border-stone bg-white">
          {cities.data?.cities.map((c) => (
            <li key={c.id} className="flex items-center justify-between px-4 py-2 text-[15px]"><span>{c.name} <span className="text-sm text-muted">{c.state_name}, {c.temple_count} temples</span></span>
              <button className="btn-ghost p-1.5 hover:text-kumkum" aria-label={`Delete ${c.name}`} onClick={async () => { try { await api(`/super-admin/cities/${c.id}`, { method: 'DELETE' }); toast('City deleted'); cities.reload(); } catch (ex) { toast((ex as Error).message, 'error'); } }}><Trash2 className="h-4 w-4" /></button></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Users({ temples }: { temples: any[] }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const list = useApi<{ users: any[] }>(`/super-admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(role ? { role } : {}) })}`, [q, role]);
  const [create, setCreate] = useState(false);
  const [nu, setNu] = useState({ email: '', fullName: '', password: '', role: 'TEMPLE_ADMIN', templeIds: [] as number[] });
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const patch = async (id: string, body: any) => { try { await api(`/super-admin/users/${id}`, { method: 'PATCH', body }); toast('User updated'); list.reload(); } catch (e) { toast((e as Error).message, 'error'); } };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" aria-label="Search users" />
        <select className="field w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role filter"><option value="">All roles</option><option value="USER">Users</option><option value="TEMPLE_ADMIN">Temple admins</option><option value="SUPER_ADMIN">Super admins</option></select>
        <button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" /> Create account</button>
      </div>
      {list.loading && <Spinner />}
      <div className="overflow-x-auto rounded-[14px] border border-stone bg-white">
        <table className="w-full text-left text-[15px]">
          <thead className="bg-surface text-sm text-muted"><tr><th className="px-3 py-2">User</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Assigned temples</th><th className="px-3 py-2">Last login</th><th className="px-3 py-2">Active</th></tr></thead>
          <tbody className="divide-y divide-stone">
            {list.data?.users.map((u) => (
              <tr key={u.id} className={cx(!u.is_active && 'opacity-60')}>
                <td className="px-3 py-2"><div className="font-medium">{u.full_name}</div><div className="text-sm text-muted">{u.email}</div></td>
                <td className="px-3 py-2"><select className="rounded border border-stone px-1 py-1 text-sm" value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })} aria-label="Role"><option value="USER">User</option><option value="TEMPLE_ADMIN">Temple admin</option><option value="SUPER_ADMIN">Super admin</option></select></td>
                <td className="px-3 py-2 text-sm">
                  {u.role === 'TEMPLE_ADMIN' ? (
                    <div className="space-y-1">
                      {u.assigned_temples.map((t: any) => <div key={t.id} className="flex items-center gap-1">{t.name}<button className="text-kumkum" aria-label={`Unassign ${t.name}`} onClick={async () => { await api('/super-admin/assignments', { method: 'DELETE', body: { userId: u.id, templeId: t.id } }); list.reload(); }}>×</button></div>)}
                      <div className="flex gap-1">
                        <select className="rounded border border-stone px-1 py-0.5 text-sm" value={assign[u.id] ?? ''} onChange={(e) => setAssign({ ...assign, [u.id]: e.target.value })} aria-label="Assign temple"><option value="">Assign temple…</option>{temples.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                        <button className="btn-outline btn-sm py-0.5" disabled={!assign[u.id]} onClick={async () => { await api('/super-admin/assignments', { body: { userId: u.id, templeId: Number(assign[u.id]) } }); toast('Temple assigned'); list.reload(); }}>Add</button>
                      </div>
                    </div>
                  ) : <span className="text-muted">—</span>}
                </td>
                <td className="px-3 py-2 text-sm text-muted">{u.last_login_at ? fmtDate(u.last_login_at) : 'Never'}</td>
                <td className="px-3 py-2"><input type="checkbox" checked={u.is_active} onChange={(e) => patch(u.id, { isActive: e.target.checked })} aria-label="Active" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={create} onClose={() => setCreate(false)} title="Create account">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await api('/super-admin/users', { body: nu }); toast('Account created'); setCreate(false); list.reload(); } catch (ex) { setErr((ex as Error).message); } }}>
          <Field label="Full name"><input className="field" required value={nu.fullName} onChange={(e) => setNu({ ...nu, fullName: e.target.value })} /></Field>
          <Field label="Email"><input type="email" className="field" required value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></Field>
          <Field label="Temporary password"><input className="field" required minLength={8} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></Field>
          <Field label="Role"><select className="field" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}><option value="TEMPLE_ADMIN">Temple admin</option><option value="USER">User</option><option value="SUPER_ADMIN">Super admin</option></select></Field>
          {nu.role === 'TEMPLE_ADMIN' && (
            <Field label="Assign temples"><select multiple className="field h-40" value={nu.templeIds.map(String)} onChange={(e) => setNu({ ...nu, templeIds: [...e.target.selectedOptions].map((o) => Number(o.value)) })}>{temples.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
          )}
          {err && <Notice tone="danger">{err}</Notice>}
          <button className="btn-ink w-full">Create account</button>
        </form>
      </Modal>
    </div>
  );
}

function Reviews() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const list = useApi<{ reviews: any[] }>(`/super-admin/reviews${status ? `?status=${status}` : ''}`, [status]);
  return (
    <div>
      <select className="field mb-3 w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option><option value="VISIBLE">Visible</option><option value="FLAGGED">Flagged</option><option value="HIDDEN">Hidden</option></select>
      <ul className="space-y-2">
        {list.data?.reviews.map((r) => (
          <li key={r.id} className="panel flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div><div className="text-sm text-muted">{r.temple_name}, {r.rating}★, {r.author} ({r.email}), {fmtDate(r.created_at)}</div><p>{r.comment ?? <em className="text-muted">No comment</em>}</p></div>
            <select className="rounded border border-stone px-2 py-1 text-sm" value={r.status} onChange={async (e) => { await api(`/super-admin/reviews/${r.id}`, { method: 'PATCH', body: { status: e.target.value } }); toast('Review updated'); list.reload(); }} aria-label="Review status"><option value="VISIBLE">Visible</option><option value="FLAGGED">Flagged</option><option value="HIDDEN">Hidden</option></select>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Activity() {
  const list = useApi<{ activity: any[] }>('/super-admin/activity');
  return (
    <div className="overflow-x-auto rounded-[14px] border border-stone bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-surface text-muted"><tr><th className="px-3 py-2">When</th><th className="px-3 py-2">User</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Details</th></tr></thead>
        <tbody className="divide-y divide-stone">
          {list.data?.activity.map((a) => (
            <tr key={a.id}><td className="whitespace-nowrap px-3 py-1.5 text-muted">{fmtDate(a.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td className="px-3 py-1.5">{a.full_name ?? 'Guest'}</td><td className="px-3 py-1.5">{sentence(a.action)}</td><td className="px-3 py-1.5 text-muted">{a.entity_type ? `${a.entity_type} #${a.entity_id}` : ''} {a.metadata?.q ? `“${a.metadata.q}”` : ''}{a.metadata?.demo ? ' (demo)' : ''}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
