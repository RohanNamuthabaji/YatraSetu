import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { EmptyState, Field, Modal, Notice, Spinner, VerificationBadge, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { cx, fmtDate, sentence } from '../../lib/utils';
import { StatusPill } from '../LostFoundCase';

export function AnnouncementsManager({ templeId, allowGlobal = false }: { templeId: number | null; allowGlobal?: boolean }) {
  const toast = useToast();
  const list = useApi<{ announcements: any[] }>('/admin/announcements');
  const [f, setF] = useState({ title: '', body: '', priority: 'INFO', endsAt: '', global: false });
  const [err, setErr] = useState('');
  const rows = (list.data?.announcements ?? []).filter((a) => (templeId ? a.temple_id === templeId : true));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-2">
        {list.loading && <Spinner />}
        {rows.length === 0 && !list.loading && <EmptyState title="No announcements" />}
        {rows.map((a) => (
          <div key={a.id} className="panel flex items-start justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-2"><span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', a.priority === 'URGENT' ? 'bg-kumkum-soft text-kumkum' : a.priority === 'IMPORTANT' ? 'bg-marigold-soft text-marigold-deep' : 'bg-stone')}>{sentence(a.priority)}</span><span className="text-xs text-muted">{a.temple_name ?? 'All users'}, {fmtDate(a.created_at)}{a.ends_at ? `, until ${fmtDate(a.ends_at)}` : ''}</span></div>
              <h3 className="mt-1 text-lg">{a.title}</h3><p className="text-[15px] text-ink-2">{a.body}</p>
            </div>
            <button className="btn-ghost p-2 hover:text-kumkum" aria-label="Delete announcement" onClick={async () => { await api(`/admin/announcements/${a.id}`, { method: 'DELETE' }); toast('Announcement removed'); list.reload(); }}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <form className="panel h-fit space-y-3 p-4" onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        try {
          await api('/admin/announcements', { body: { templeId: allowGlobal && f.global ? null : templeId, title: f.title, body: f.body, priority: f.priority, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null } });
          setF({ title: '', body: '', priority: 'INFO', endsAt: '', global: false });
          toast('Announcement published');
          list.reload();
        } catch (ex) { setErr((ex as Error).message); }
      }}>
        <h3 className="text-lg">Publish an announcement</h3>
        <Field label="Title"><input className="field" required minLength={3} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Message"><textarea className="field min-h-24" required minLength={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Priority"><select className="field" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="INFO">Info</option><option value="IMPORTANT">Important</option><option value="URGENT">Urgent</option></select></Field>
          <Field label="Show until"><input type="date" className="field" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>
        {allowGlobal && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.global || !templeId} disabled={!templeId} onChange={(e) => setF({ ...f, global: e.target.checked })} /> Platform-wide (home page)</label>}
        {err && <Notice tone="danger">{err}</Notice>}
        <button className="btn-ink w-full">Publish</button>
      </form>
    </div>
  );
}

export function FestivalsManager({ templeId, temples }: { templeId: number | null; temples: { id: number; name: string }[] }) {
  const toast = useToast();
  const list = useApi<{ festivals: any[] }>('/admin/festivals');
  const [edit, setEdit] = useState<any>(null);
  const rows = (list.data?.festivals ?? []).filter((f) => (templeId ? f.temple_id === templeId : true));
  return (
    <div>
      <button className="btn-primary btn-sm mb-3" onClick={() => setEdit({ templeId, name: '', startDate: '', endDate: '', dateStatus: 'AWAITING_OFFICIAL', description: '', specialTimings: '', source: '', sourceUrl: '' })}><Plus className="h-4 w-4" /> Add festival</button>
      {list.loading && <Spinner />}
      <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
        {rows.length === 0 && !list.loading && <li className="p-4 text-muted">No festivals yet.</li>}
        {rows.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div><div className="font-semibold">{f.name}</div><div className="text-sm text-muted">{f.temple_name ?? 'No temple'}, {fmtDate(f.start_date)}{f.end_date ? ` – ${fmtDate(f.end_date)}` : ''}, {sentence(f.date_status)}</div></div>
            <div className="flex items-center gap-1">
              <VerificationBadge status={f.verification_status} compact />
              <button className="btn-outline btn-sm" onClick={() => setEdit({ id: f.id, templeId: f.temple_id, name: f.name, startDate: f.start_date, endDate: f.end_date ?? '', dateStatus: f.date_status, description: f.description, specialTimings: f.special_timings ?? '', source: f.source ?? '', sourceUrl: f.source_url ?? '' })}>Edit</button>
              <button className="btn-ghost p-2 hover:text-kumkum" aria-label="Delete festival" onClick={async () => { if (!confirm(`Delete ${f.name}?`)) return; await api(`/admin/festivals/${f.id}`, { method: 'DELETE' }); toast('Festival deleted'); list.reload(); }}><Trash2 className="h-4 w-4" /></button>
            </div>
          </li>
        ))}
      </ul>
      {edit && <FestivalModal value={edit} temples={temples} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Festival saved'); list.reload(); }} />}
    </div>
  );
}

function FestivalModal({ value, temples, onClose, onSaved }: { value: any; temples: { id: number; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(value);
  const [err, setErr] = useState('');
  return (
    <Modal open onClose={onClose} title={f.id ? 'Edit festival' : 'Add festival'}>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        const body = { ...f, templeId: f.templeId ? Number(f.templeId) : null, endDate: f.endDate || null, specialTimings: f.specialTimings || null, source: f.source || null, sourceUrl: f.sourceUrl || null };
        delete body.id;
        try { await api(f.id ? `/admin/festivals/${f.id}` : '/admin/festivals', { method: f.id ? 'PUT' : 'POST', body }); onSaved(); } catch (ex) { setErr((ex as Error).message); }
      }}>
        <Field label="Temple"><select className="field" value={f.templeId ?? ''} onChange={(e) => setF({ ...f, templeId: e.target.value })}><option value="">— none —</option>{temples.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Name"><input className="field" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start date"><input type="date" className="field" required value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="End date"><input type="date" className="field" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
        </div>
        <Field label="Date status" hint="Use “Confirmed” only when the temple has announced the date"><select className="field" value={f.dateStatus} onChange={(e) => setF({ ...f, dateStatus: e.target.value })}><option value="CONFIRMED">Confirmed</option><option value="APPROXIMATE">Approximate</option><option value="AWAITING_OFFICIAL">Awaiting official confirmation</option></select></Field>
        <Field label="Description"><textarea className="field min-h-20" required minLength={5} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Special timings"><input className="field" value={f.specialTimings} onChange={(e) => setF({ ...f, specialTimings: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Source"><input className="field" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="e.g. Temple notice" /></Field>
          <Field label="Source URL"><input type="url" className="field" value={f.sourceUrl} onChange={(e) => setF({ ...f, sourceUrl: e.target.value })} /></Field>
        </div>
        {err && <Notice tone="danger">{err}</Notice>}
        <button className="btn-ink w-full">Save festival</button>
      </form>
    </Modal>
  );
}

export function LostFoundQueue() {
  const [status, setStatus] = useState('');
  const list = useApi<{ cases: any[] }>(`/lost-found/admin/cases${status ? `?status=${status}` : ''}`, [status]);
  return (
    <div>
      <select className="field mb-3 w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
        <option value="">All statuses</option>{['OPEN', 'UNDER_INVESTIGATION', 'POSSIBLE_MATCH', 'RETURNED', 'CLOSED'].map((s) => <option key={s} value={s}>{sentence(s)}</option>)}
      </select>
      {list.loading && <Spinner />}
      <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
        {list.data?.cases.length === 0 && <li className="p-4 text-muted">No cases.</li>}
        {list.data?.cases.map((c) => (
          <li key={c.id}><Link to={`/lost-found/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
            <div><div className="font-semibold">{c.item_name} <span className="text-sm font-normal text-muted">({c.case_type.toLowerCase()})</span></div><div className="text-sm text-muted">{c.case_code}, {c.temple_name ?? c.location_text ?? '—'}, {fmtDate(c.occurred_on)}{c.matched_case_code ? `, linked to ${c.matched_case_code}` : ''}</div></div>
            <StatusPill status={c.status} />
          </Link></li>
        ))}
      </ul>
    </div>
  );
}

export function ReportsList({ superAdmin = false, templeId }: { superAdmin?: boolean; templeId?: number | null }) {
  const toast = useToast();
  const list = useApi<{ reports: any[] }>('/admin/reports');
  const [active, setActive] = useState<any>(null);
  const [response, setResponse] = useState('');
  const rows = (list.data?.reports ?? []).filter((r) => (templeId ? r.temple_id === templeId : true));
  const act = async (kind: 'IN_REVIEW' | 'RESOLVED' | 'DISMISS' | 'RESOLVE') => {
    if (!response.trim()) return toast('Write a response first', 'error');
    if (kind === 'DISMISS' || kind === 'RESOLVE') await api(`/super-admin/reports/${active.id}/resolve`, { body: { action: kind, response } });
    else await api(`/admin/reports/${active.id}/respond`, { body: { status: kind, response } });
    toast('Response saved');
    setActive(null); setResponse(''); list.reload();
  };
  return (
    <div>
      {list.loading && <Spinner />}
      <ul className="space-y-2">
        {rows.length === 0 && !list.loading && <EmptyState title="No reports" />}
        {rows.map((r) => (
          <li key={r.id} className={cx('panel p-4', ['RESOLVED', 'DISMISSED'].includes(r.status) && 'opacity-70')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm text-muted">{r.temple_name}, {sentence(r.entity_type)}, {sentence(r.reason)}, by {r.reporter ?? 'unknown'} on {fmtDate(r.created_at)}</div>
              <span className="rounded-full bg-stone px-2 py-0.5 text-xs font-semibold">{sentence(r.status)}</span>
            </div>
            <p className="mt-1">{r.details}</p>
            {r.response && <p className="mt-1 text-sm text-ink-2">Response: {r.response} {r.responded_by_name && `— ${r.responded_by_name}`}</p>}
            {!['RESOLVED', 'DISMISSED'].includes(r.status) && <button className="btn-outline btn-sm mt-2" onClick={() => { setActive(r); setResponse(r.response ?? ''); }}>Respond</button>}
          </li>
        ))}
      </ul>
      <Modal open={!!active} onClose={() => setActive(null)} title="Respond to report">
        {active && (
          <div className="space-y-3">
            <p className="text-[15px] text-ink-2">{active.details}</p>
            <Field label="Response to the reporter"><textarea className="field min-h-24" value={response} onChange={(e) => setResponse(e.target.value)} /></Field>
            {!superAdmin && <p className="text-sm text-muted">To fix the data, submit a correction from the Timings/Rules/Facilities tab — it goes to an administrator for verification.</p>}
            <div className="flex flex-wrap gap-2">
              {superAdmin ? (
                <>
                  <button className="btn-ink" onClick={() => act('RESOLVE')}>Resolve (keep flagged status)</button>
                  <button className="btn-outline" onClick={() => act('DISMISS')}>Dismiss and restore previous status</button>
                </>
              ) : (
                <>
                  <button className="btn-outline" onClick={() => act('IN_REVIEW')}>Mark in review</button>
                  <button className="btn-ink" onClick={() => act('RESOLVED')}>Mark resolved</button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
