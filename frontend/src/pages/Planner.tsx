import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { ItineraryEditor, toPayload, type Item } from '../components/ItineraryEditor';
import { Field, MiniMarkdown, Notice, PageHeader, Spinner, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { cx, fmtDate } from '../lib/utils';

export default function Planner() {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const cities = useApi<{ cities: any[] }>('/geo/cities');
  const states = useApi<{ states: any[] }>('/geo/states');
  const mine = useApi<{ itineraries: any[] }>(user ? '/itineraries' : null, [user?.id]);
  const prefs = user?.travel_types ?? [];

  const [f, setF] = useState({
    startLocation: '',
    destination: sp.get('destination') ?? '',
    startDate: '',
    days: Number(sp.get('days') ?? 3),
    travellers: 2,
    budget: 'MODERATE',
    travelGroup: prefs.includes('SOLO') ? 'SOLO' : prefs.includes('FRIENDS') ? 'FRIENDS' : 'FAMILY',
    withChildren: prefs.includes('CHILDREN'),
    withElderly: prefs.includes('ELDERLY'),
    wheelchair: prefs.includes('WHEELCHAIR'),
    pace: 'BALANCED',
    includeAttractions: true,
    preferredTempleIds: sp.get('temple') ? [Number(sp.get('temple'))] : ([] as number[]),
  });
  const [plan, setPlan] = useState<any>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [days, setDays] = useState(3);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [destTemples, setDestTemples] = useState<any[]>([]);
  const upd = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const d = f.destination.trim().toLowerCase();
    if (d.length < 3) return setDestTemples([]);
    const city = cities.data?.cities.find((c) => c.name.toLowerCase() === d);
    const state = states.data?.states.find((s) => s.name.toLowerCase() === d);
    const qs = city ? `city=${city.slug}` : state ? `state=${state.slug}` : `q=${encodeURIComponent(d)}`;
    api(`/temples?${qs}&pageSize=20`).then((r) => setDestTemples(r.temples)).catch(() => setDestTemples([]));
  }, [f.destination, cities.data, states.data]);

  const generate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api('/itineraries/generate', { body: { ...f, startDate: f.startDate || null, startLocation: f.startLocation || null, travelGroup: f.travelGroup } });
      setPlan(r);
      setItems(r.plan.items);
      setDays(f.days);
      setTitle(r.plan.title);
      setTimeout(() => document.getElementById('plan-result')?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (ex) { setErr((ex as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!user) { toast('Log in to save your itinerary', 'info'); return nav('/login?next=/plan'); }
    setBusy(true);
    try {
      const r = await api('/itineraries', { body: { ...f, startDate: f.startDate || null, startLocation: f.startLocation || null, days, title: title || plan.plan.title, items: toPayload(items), generatedBy: plan.generatedBy } });
      toast('Itinerary saved');
      nav(`/plan/${r.itinerary.id}`);
    } catch (ex) { toast((ex as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Plan your yatra" intro="Tell us where you’re going and who’s travelling. We’ll draft a day-by-day plan you can reorder, edit and save." />
      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <form className="panel grid gap-4 p-5 sm:grid-cols-2" onSubmit={generate}>
          <Field label="Starting from"><input className="field" value={f.startLocation} onChange={(e) => upd('startLocation', e.target.value)} placeholder="e.g. Chennai" /></Field>
          <Field label="Destination" hint="A city, state or temple">
            <input className="field" required list="dest-list" value={f.destination} onChange={(e) => upd('destination', e.target.value)} placeholder="e.g. Varanasi or Tamil Nadu" />
            <datalist id="dest-list">
              {cities.data?.cities.map((c) => <option key={c.slug} value={c.name}>{c.state_name}</option>)}
              {states.data?.states.map((s) => <option key={s.slug} value={s.name} />)}
            </datalist>
          </Field>
          <Field label="Travel date"><input type="date" className="field" value={f.startDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => upd('startDate', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Days"><input type="number" min={1} max={14} className="field" value={f.days} onChange={(e) => upd('days', Math.max(1, Math.min(14, Number(e.target.value))))} /></Field>
            <Field label="Travellers"><input type="number" min={1} max={50} className="field" value={f.travellers} onChange={(e) => upd('travellers', Math.max(1, Number(e.target.value)))} /></Field>
          </div>
          <Field label="Budget"><select className="field" value={f.budget} onChange={(e) => upd('budget', e.target.value)}><option value="ECONOMY">Economy</option><option value="MODERATE">Moderate</option><option value="PREMIUM">Premium</option></select></Field>
          <Field label="Travelling as"><select className="field" value={f.travelGroup} onChange={(e) => upd('travelGroup', e.target.value)}><option value="SOLO">Solo</option><option value="FRIENDS">Friends</option><option value="FAMILY">Family</option></select></Field>
          <fieldset className="sm:col-span-2">
            <legend className="label">Pace</legend>
            <div className="flex flex-wrap gap-2">
              {[['RELAXED', 'Relaxed — 2 temples a day'], ['BALANCED', 'Balanced — 3 a day'], ['PACKED', 'Packed — 4 a day']].map(([v, l]) => (
                <button type="button" key={v} className={cx('chip', f.pace === v && 'chip-on')} onClick={() => upd('pace', v)} aria-pressed={f.pace === v}>{l}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="label">Travel needs</legend>
            {[['withChildren', 'Travelling with children'], ['withElderly', 'Travelling with elderly people'], ['wheelchair', 'Wheelchair user in the group'], ['includeAttractions', 'Include nearby attractions']].map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="h-4 w-4 accent-[#1b2340]" checked={(f as any)[k]} onChange={(e) => upd(k, e.target.checked)} /> {l}</label>
            ))}
          </fieldset>
          {destTemples.length > 0 && (
            <fieldset className="sm:col-span-2">
              <legend className="label">Temples you definitely want to visit</legend>
              <div className="flex flex-wrap gap-1.5">
                {destTemples.map((t) => {
                  const on = f.preferredTempleIds.includes(t.id);
                  return <button type="button" key={t.id} className={cx('chip text-[13.5px]', on && 'chip-on')} aria-pressed={on} onClick={() => upd('preferredTempleIds', on ? f.preferredTempleIds.filter((x) => x !== t.id) : [...f.preferredTempleIds, t.id])}>{t.name}</button>;
                })}
              </div>
            </fieldset>
          )}
          {err && <Notice tone="danger" className="sm:col-span-2">{err}</Notice>}
          <button className="btn-primary sm:col-span-2" disabled={busy}><Sparkles className="h-4 w-4" /> {busy ? 'Planning…' : 'Create my plan'}</button>
        </form>

        <aside>
          <h2 className="text-lg">Your saved plans</h2>
          {!user && <p className="mt-1 text-sm text-muted"><Link to="/login?next=/plan" className="underline">Log in</Link> to save and reopen plans.</p>}
          {mine.loading && <Spinner />}
          <ul className="mt-2 space-y-2">
            {mine.data?.itineraries.map((i) => (
              <li key={i.id}><Link to={`/plan/${i.id}`} className="block rounded-xl border border-stone bg-white px-3 py-2.5 hover:border-ink-3"><span className="font-semibold">{i.title}</span><span className="block text-sm text-muted">{i.days} days{i.start_date ? `, from ${fmtDate(i.start_date)}` : ''}</span></Link></li>
            ))}
            {mine.data?.itineraries.length === 0 && <li className="text-sm text-muted">No saved plans yet.</li>}
          </ul>
        </aside>
      </div>

      {plan && (
        <section id="plan-result" className="mt-10">
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="flex-1">
              <label className="label" htmlFor="plan-title">Plan name</label>
              <input id="plan-title" className="field max-w-xl font-display text-2xl font-semibold" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <button className="btn-outline" onClick={() => generate()} disabled={busy}>Regenerate</button>
              <button className="btn-ink" onClick={save} disabled={busy}>Save itinerary</button>
            </div>
          </div>
          <Notice tone="info" className="mb-3">{plan.plan.estimateNotice}</Notice>
          {plan.plan.warnings.map((w: string) => <Notice key={w} tone="warn" className="mb-2">{w}</Notice>)}
          {plan.aiTips && <div className="panel mb-4 p-4"><h3 className="text-lg">Tips from Yatra AI</h3><MiniMarkdown text={plan.aiTips} /></div>}
          <ItineraryEditor items={items} days={days} onChange={(i, d) => { setItems(i); setDays(d); }} />
        </section>
      )}
    </div>
  );
}
