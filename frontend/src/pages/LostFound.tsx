import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PackageOpen, PackageSearch, Search } from 'lucide-react';
import { EmptyState, Field, Notice, PageHeader, Spinner, Tabs, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { fmtDate, sentence } from '../lib/utils';
import { StatusPill } from './LostFoundCase';

export const LF_CATEGORIES = ['BAG', 'WALLET', 'PHONE', 'DOCUMENTS', 'JEWELLERY', 'FOOTWEAR', 'CLOTHING', 'ELECTRONICS', 'KEYS', 'CHILD_ITEM', 'OTHER'];
type Tab = 'lost' | 'found' | 'track';

export default function LostFound() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('lost');
  return (
    <div>
      <PageHeader title="Lost and found" intro="Report something you lost or found at a temple. Each report gets a case ID, and we look for matching reports automatically. Your contact details are only shared with administrators." />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'lost', label: 'I lost something' }, { id: 'found', label: 'I found something' }, { id: 'track', label: 'Track my cases' }]} />
      {!user ? (
        <EmptyState icon={<PackageSearch className="h-8 w-8" />} title="Log in to file or track a report" action={<Link to="/login?next=/lost-found" className="btn-ink">Log in or create an account</Link>}>
          An account lets us send you updates and keep your contact details private.
        </EmptyState>
      ) : tab === 'track' ? <Track /> : <CaseForm key={tab} type={tab === 'lost' ? 'LOST' : 'FOUND'} />}
      <Notice className="mt-8 max-w-3xl">If a person (especially a child) is missing, inform the nearest police officer or temple security immediately and dial <a href="tel:112" className="font-semibold underline">112</a>. This application does not notify the police for you.</Notice>
    </div>
  );
}

function CaseForm({ type }: { type: 'LOST' | 'FOUND' }) {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const temples = useApi<{ temples: any[] }>('/maps/markers');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<any>(null);
  const today = new Date().toISOString().slice(0, 10);

  if (result) {
    return (
      <div className="panel max-w-2xl p-6">
        <PackageOpen className="h-8 w-8 text-tulsi" />
        <h2 className="mt-2 text-2xl">Report registered</h2>
        <p className="mt-1 text-ink-2">Your case ID is <strong className="font-display text-xl">{result.case.case_code}</strong>. Keep it for tracking.</p>
        {result.matches.length > 0 ? (
          <Notice tone="ok" className="mt-4">We found {result.matches.length} report{result.matches.length > 1 ? 's' : ''} that may match. An administrator will verify before anyone’s contact details are shared.</Notice>
        ) : <p className="mt-3 text-muted">No matching reports yet. We’ll notify you if one is filed.</p>}
        <div className="mt-5 flex gap-2"><button className="btn-ink" onClick={() => nav(`/lost-found/${result.case.id}`)}>Open case</button><button className="btn-outline" onClick={() => setResult(null)}>File another report</button></div>
      </div>
    );
  }

  return (
    <form className="panel grid max-w-3xl gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      setErr('');
      const fd = new FormData(e.currentTarget);
      fd.set('caseType', type);
      if (!fd.get('templeId')) fd.delete('templeId');
      if (photo) fd.set('photo', photo); else fd.delete('photo');
      setBusy(true);
      try { const r = await api('/lost-found', { form: fd }); setResult(r); toast('Report registered'); } catch (ex) { setErr((ex as Error).message); } finally { setBusy(false); }
    }}>
      {type === 'LOST' && <Field label="What did you lose?"><input name="itemName" className="field" required minLength={2} maxLength={120} placeholder="e.g. Black backpack" /></Field>}
      {type === 'FOUND' && <Field label="What did you find?"><input name="itemName" className="field" required minLength={2} maxLength={120} placeholder="e.g. Child’s sandal" /></Field>}
      <Field label="Category"><select name="category" className="field" required>{LF_CATEGORIES.map((c) => <option key={c} value={c}>{sentence(c)}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Description" hint="Colour, brand, marks, what was inside. Avoid sharing ID numbers."><textarea name="description" className="field min-h-24" required minLength={5} maxLength={2000} /></Field></div>
      <Field label="Temple (if any)">
        <select name="templeId" className="field" defaultValue="">
          <option value="">Not at a listed temple</option>
          {temples.data?.temples.map((t) => <option key={t.id} value={t.id}>{t.name} — {t.city_name}</option>)}
        </select>
      </Field>
      <Field label="Where exactly?"><input name="locationText" className="field" maxLength={300} placeholder="e.g. Near Gate 4 lockers" /></Field>
      <Field label="Date"><input type="date" name="occurredOn" className="field" required max={today} defaultValue={today} /></Field>
      <Field label="Approximate time"><input name="approxTime" className="field" maxLength={40} placeholder="e.g. Around 7 am" /></Field>
      <div className="sm:col-span-2"><Field label="Photo (optional)" hint="JPEG, PNG or WebP up to 5 MB"><input type="file" accept="image/jpeg,image/png,image/webp" className="field" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field></div>
      <fieldset className="grid gap-4 border-t border-stone pt-4 sm:col-span-2 sm:grid-cols-3">
        <legend className="mb-2 text-sm text-muted">Contact details — visible only to you and administrators</legend>
        <Field label="Name"><input name="contactName" className="field" required defaultValue={user?.full_name.replace(/\s*\(.*\)$/, '')} /></Field>
        <Field label="Phone"><input name="contactPhone" className="field" inputMode="tel" defaultValue={user?.phone ?? ''} pattern="[+0-9 \-]*" /></Field>
        <Field label="Email"><input name="contactEmail" type="email" className="field" defaultValue={user?.email} /></Field>
      </fieldset>
      {err && <Notice tone="danger" className="sm:col-span-2">{err}</Notice>}
      <button className="btn-primary sm:col-span-2" disabled={busy}>{busy ? 'Submitting…' : type === 'LOST' ? 'Report lost item' : 'Report found item'}</button>
    </form>
  );
}

function Track() {
  const nav = useNavigate();
  const mine = useApi<{ cases: any[] }>('/lost-found/mine');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="max-w-3xl">
      <form className="mb-5 flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        try { const r = await api(`/lost-found/code/${encodeURIComponent(code.trim())}`); nav(`/lost-found/${r.id}`); } catch (ex) { setErr((ex as Error).message); }
      }}>
        <input className="field flex-1 uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Case ID, e.g. YS-L-2026-ABC123" aria-label="Case ID" />
        <button className="btn-ink"><Search className="h-4 w-4" /> Find</button>
      </form>
      {err && <Notice tone="danger" className="mb-4">{err}</Notice>}
      {mine.loading && <Spinner />}
      {mine.data?.cases.length === 0 && <EmptyState title="You haven’t filed any reports" />}
      <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
        {mine.data?.cases.map((c) => (
          <li key={c.id}>
            <Link to={`/lost-found/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
              <div><div className="font-semibold">{c.item_name} <span className="text-sm font-normal text-muted">({c.case_type === 'LOST' ? 'lost' : 'found'})</span></div><div className="text-sm text-muted">{c.case_code}, {c.temple_name ?? 'other location'}, {fmtDate(c.occurred_on)}</div></div>
              <StatusPill status={c.status} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
