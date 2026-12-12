import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BackLink, ErrorState, Field, Modal, Notice, Spinner, useToast } from '../components/ui';
import { api, assetUrl } from '../lib/api';
import { useApi } from '../lib/hooks';
import { cx, fmtDate, sentence } from '../lib/utils';

const STATUS_STYLE: Record<string, string> = {
  OPEN: 'bg-stone text-ink-2', UNDER_INVESTIGATION: 'bg-[#e6ecfa] text-ink-2', POSSIBLE_MATCH: 'bg-marigold-soft text-marigold-deep', RETURNED: 'bg-tulsi-soft text-tulsi', CLOSED: 'bg-stone text-muted',
};
export function StatusPill({ status }: { status: string }) {
  return <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_STYLE[status])}>{sentence(status)}</span>;
}
const FLOW = ['OPEN', 'UNDER_INVESTIGATION', 'POSSIBLE_MATCH', 'RETURNED'];

export default function LostFoundCase() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<any>(`/lost-found/${id}`, [id]);
  const [msg, setMsg] = useState('');
  const [internal, setInternal] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const c = data.case;
  const { isOwner, isAdmin } = data.permissions;
  const resolved = ['RETURNED', 'CLOSED'].includes(c.status);
  const step = FLOW.indexOf(c.status);

  return (
    <div className="max-w-5xl">
      <BackLink to={isAdmin && !isOwner ? '/admin' : '/lost-found'}>{isAdmin && !isOwner ? 'Admin portal' : 'Lost and found'}</BackLink>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-display text-lg font-semibold text-ink-3">{c.case_code}</p>
          <h1 className="text-3xl">{c.item_name} <span className="text-xl font-normal text-muted">— {c.case_type === 'LOST' ? 'lost' : 'found'}</span></h1>
          {c.is_demo && <span className="text-xs text-muted">Demo case</span>}
        </div>
        <StatusPill status={c.status} />
      </div>

      {c.status !== 'CLOSED' && (
        <ol className="mt-5 grid grid-cols-4 gap-1" aria-label="Case progress">
          {FLOW.map((s, i) => (
            <li key={s} className="text-center text-xs">
              <div className={cx('mb-1 h-1.5 rounded-full', i <= step ? 'bg-marigold' : 'bg-stone')} />
              <span className={i <= step ? 'text-ink' : 'text-muted'}>{sentence(s)}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="panel grid gap-4 p-5 sm:grid-cols-[1fr_160px]">
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[15px]">
              <dt className="text-muted">Category</dt><dd>{sentence(c.category)}</dd>
              <dt className="text-muted">Description</dt><dd>{c.description}</dd>
              <dt className="text-muted">Temple</dt><dd>{c.temple_name ? <Link to={`/temples/${c.temple_slug}`} className="underline">{c.temple_name}</Link> : '—'}</dd>
              <dt className="text-muted">Location</dt><dd>{c.location_text ?? '—'}</dd>
              <dt className="text-muted">When</dt><dd>{fmtDate(c.occurred_on)}{c.approx_time ? `, ${c.approx_time}` : ''}</dd>
              <dt className="text-muted">Contact</dt><dd>{c.contact_name}{c.contact_phone ? `, ${c.contact_phone}` : ''}{c.contact_email ? `, ${c.contact_email}` : ''}</dd>
              {c.matched_case_code && <><dt className="text-muted">Linked case</dt><dd>{c.matched_case_code}</dd></>}
            </dl>
            {c.photo_url && <img src={assetUrl(c.photo_url)!} alt="Item" className="h-40 w-full rounded-lg object-cover" />}
          </section>

          <section>
            <h2 className="mb-2 text-xl">Updates</h2>
            <ol className="space-y-2">
              {data.updates.map((u: any) => (
                <li key={u.id} className={cx('rounded-xl border p-3 text-[15px]', u.is_internal ? 'border-dashed border-marigold/60 bg-marigold-soft/40' : 'border-stone bg-white')}>
                  <div className="flex justify-between text-xs text-muted"><span>{u.author}{u.is_internal ? ' — internal note' : ''}</span><span>{fmtDate(u.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>
                  <p className="mt-0.5">{u.message}</p>
                </li>
              ))}
            </ol>
            {!resolved && (
              <form className="mt-3 space-y-2" onSubmit={async (e) => {
                e.preventDefault();
                if (!msg.trim()) return;
                await api(`/lost-found/${c.id}/messages`, { body: { message: msg.trim(), internal } });
                setMsg(''); toast('Message added'); reload();
              }}>
                <textarea className="field min-h-20" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={isAdmin ? 'Message to the reporter (or internal note)' : 'Message the administrators'} aria-label="Message" />
                <div className="flex items-center justify-between">
                  {isAdmin ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (not visible to reporter)</label> : <span />}
                  <button className="btn-ink btn-sm" disabled={!msg.trim()}>Send</button>
                </div>
              </form>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          {isOwner && !resolved && (
            <div className="panel space-y-2 p-4">
              <h2 className="text-lg">{c.case_type === 'LOST' ? 'Got your item back?' : 'Handed the item over?'}</h2>
              <button className="btn-primary w-full" onClick={async () => { await api(`/lost-found/${c.id}/confirm-return`, { method: 'POST' }); toast('Marked as returned'); reload(); }}>Confirm it was returned</button>
              <button className="btn-ghost w-full" onClick={() => setCloseOpen(true)}>Close this case</button>
            </div>
          )}
          {isAdmin && (
            <div className="panel space-y-2 p-4">
              <h2 className="text-lg">Admin actions</h2>
              <button className="btn-ink w-full" onClick={() => setStatusOpen(true)}>Update status</button>
              {!resolved && <button className="btn-ghost w-full" onClick={() => setCloseOpen(true)}>Close case</button>}
            </div>
          )}
          <section className="panel p-4">
            <h2 className="text-lg">Possible matches</h2>
            {data.matches.length === 0 && <p className="text-sm text-muted">No similar reports right now.</p>}
            <ul className="mt-2 space-y-2">
              {data.matches.map((m: any) => (
                <li key={m.id} className="rounded-lg bg-surface p-3 text-[15px]">
                  <div className="flex justify-between"><span className="font-semibold">{m.item_name}</span><span className="text-sm text-muted">{m.score}% match</span></div>
                  <div className="text-sm text-muted">{m.case_code}, {m.temple_name ?? m.location_text ?? ''}, {fmtDate(m.occurred_on)}</div>
                  <div className="text-xs text-muted">{m.reasons.join('; ')}</div>
                  {m.contact && <div className="mt-1 text-sm">Contact (admin only): {m.contact.contact_name}, {m.contact.contact_phone ?? ''} {m.contact.contact_email ?? ''}</div>}
                </li>
              ))}
            </ul>
            {!isAdmin && data.matches.length > 0 && <p className="mt-2 text-xs text-muted">For everyone’s privacy, contact details are shared only after an administrator verifies ownership.</p>}
          </section>
        </aside>
      </div>

      <StatusModal open={statusOpen} onClose={() => setStatusOpen(false)} c={c} matches={data.matches} onDone={() => { setStatusOpen(false); toast('Status updated'); reload(); }} />
      <Modal open={closeOpen} onClose={() => setCloseOpen(false)} title="Close this case?">
        <CloseForm id={c.id} onDone={() => { setCloseOpen(false); toast('Case closed'); reload(); }} />
      </Modal>
    </div>
  );
}

function CloseForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <form onSubmit={async (e) => { e.preventDefault(); await api(`/lost-found/${id}/close`, { body: { reason: reason || undefined } }); onDone(); }}>
      <Field label="Reason (optional)"><input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Found it myself" /></Field>
      <button className="btn-danger mt-4 w-full">Close case</button>
    </form>
  );
}

function StatusModal({ open, onClose, c, matches, onDone }: { open: boolean; onClose: () => void; c: any; matches: any[]; onDone: () => void }) {
  const [status, setStatus] = useState(c.status);
  const [message, setMessage] = useState('');
  const [match, setMatch] = useState<string>(c.matched_case_id ? String(c.matched_case_id) : '');
  const [err, setErr] = useState('');
  return (
    <Modal open={open} onClose={onClose} title={`Update ${c.case_code}`}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        try { await api(`/lost-found/${c.id}/status`, { method: 'PATCH', body: { status, message: message || undefined, matchedCaseId: match ? Number(match) : null } }); onDone(); } catch (ex) { setErr((ex as Error).message); }
      }}>
        <Field label="Status"><select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>{['OPEN', 'UNDER_INVESTIGATION', 'POSSIBLE_MATCH', 'RETURNED', 'CLOSED'].map((s) => <option key={s} value={s}>{sentence(s)}</option>)}</select></Field>
        <Field label="Link to matching case"><select className="field" value={match} onChange={(e) => setMatch(e.target.value)}><option value="">None</option>{matches.map((m) => <option key={m.id} value={m.id}>{m.case_code} — {m.item_name}</option>)}</select></Field>
        <Field label="Message to the reporter" hint="Sent as a notification"><textarea className="field" value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        {err && <Notice tone="danger">{err}</Notice>}
        <button className="btn-ink w-full">Update status</button>
      </form>
    </Modal>
  );
}
