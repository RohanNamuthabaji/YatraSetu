import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, BedDouble, Car, Landmark, MapPin, Plus, Trash2, Utensils } from 'lucide-react';
import { api } from '../lib/api';
import { cx } from '../lib/utils';

export interface Item {
  id?: number;
  day_number: number;
  position?: number;
  item_type: 'TEMPLE' | 'ATTRACTION' | 'MEAL' | 'REST' | 'TRAVEL' | 'CUSTOM';
  temple_id?: number | null;
  temple_slug?: string | null;
  place_name: string;
  start_time?: string | null;
  duration_minutes?: number | null;
  distance_km_estimate?: number | null;
  transport_suggestion?: string | null;
  notes?: string | null;
}

const ICON = { TEMPLE: Landmark, ATTRACTION: MapPin, MEAL: Utensils, REST: BedDouble, TRAVEL: Car, CUSTOM: MapPin };
const strip = (i: Item): Item => ({ day_number: i.day_number, item_type: i.item_type, temple_id: i.temple_id ?? null, place_name: i.place_name, start_time: i.start_time ?? null, duration_minutes: i.duration_minutes ?? null, distance_km_estimate: i.distance_km_estimate != null ? Number(i.distance_km_estimate) : null, transport_suggestion: i.transport_suggestion ?? null, notes: i.notes ?? null, temple_slug: i.temple_slug });
export const toPayload = (items: Item[]) => items.map((i, idx) => { const s = strip(i); delete s.temple_slug; return { ...s, position: idx }; });

export function ItineraryEditor({ items, days, onChange, readOnly = false }: { items: Item[]; days: number; onChange?: (items: Item[], days: number) => void; readOnly?: boolean }) {
  const [adding, setAdding] = useState<number | null>(null);
  const maxDay = Math.max(days, ...items.map((i) => i.day_number));
  const byDay = Array.from({ length: maxDay }, (_, d) => items.filter((i) => i.day_number === d + 1));

  const update = (next: Item[], nextDays = maxDay) => onChange?.(next, nextDays);
  const move = (item: Item, dir: -1 | 1) => {
    const day = items.filter((i) => i.day_number === item.day_number);
    const idx = day.indexOf(item);
    const swap = day[idx + dir];
    if (!swap) return;
    const a = items.indexOf(item);
    const b = items.indexOf(swap);
    const next = [...items];
    [next[a], next[b]] = [next[b], next[a]];
    update(next);
  };
  const setDay = (item: Item, d: number) => update([...items.filter((i) => i !== item), { ...item, day_number: d }]);
  const remove = (item: Item) => update(items.filter((i) => i !== item));
  const edit = (item: Item, patch: Partial<Item>) => update(items.map((i) => (i === item ? { ...i, ...patch } : i)));

  return (
    <div className="space-y-6">
      {byDay.map((list, d) => (
        <section key={d} aria-labelledby={`day-${d + 1}`}>
          <h3 id={`day-${d + 1}`} className="mb-2 flex items-baseline gap-3 text-xl">Day {d + 1} <span className="text-sm font-normal text-muted">{list.filter((i) => i.item_type === 'TEMPLE').length} temple stops</span></h3>
          <ol className="relative space-y-2 border-l-2 border-stone pl-5">
            {list.length === 0 && <li className="text-sm text-muted">No stops yet.</li>}
            {list.map((it, idx) => {
              const Icon = ICON[it.item_type] ?? MapPin;
              const muted = it.item_type === 'TRAVEL' || it.item_type === 'REST';
              return (
                <li key={`${it.id ?? ''}-${idx}-${it.place_name}`} className={cx('relative rounded-xl border bg-white p-3', muted ? 'border-dashed border-stone' : 'border-stone')}>
                  <span className={cx('absolute -left-[31px] top-3.5 grid h-5 w-5 place-items-center rounded-full ring-4 ring-surface', it.item_type === 'TEMPLE' ? 'bg-marigold' : 'bg-stone')}>
                    <Icon className="h-3 w-3 text-ink" />
                  </span>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        {it.start_time && <span className="font-display text-sm font-semibold text-ink-3">{it.start_time}</span>}
                        {it.temple_slug || (it.item_type === 'TEMPLE' && it.temple_id) ? (
                          <Link to={`/temples/${it.temple_slug ?? it.temple_id}`} className={cx('font-semibold hover:underline', muted && 'text-ink-2')}>{it.place_name}</Link>
                        ) : (
                          <span className={cx('font-semibold', muted && 'font-medium text-ink-2')}>{it.place_name}</span>
                        )}
                      </div>
                      <div className="text-sm text-muted">
                        {[it.duration_minutes ? `${it.duration_minutes} min` : null, it.distance_km_estimate ? `~${Number(it.distance_km_estimate)} km (estimate)` : null, it.transport_suggestion].filter(Boolean).join(', ')}
                      </div>
                      {readOnly ? (it.notes && <p className="mt-1 text-[15px] text-ink-2">{it.notes}</p>) : (
                        <input className="mt-1 w-full rounded border border-transparent bg-transparent px-1 text-[15px] text-ink-2 hover:border-stone focus:border-ink-3 focus:outline-none" value={it.notes ?? ''} placeholder="Add a note" onChange={(e) => edit(it, { notes: e.target.value })} aria-label={`Notes for ${it.place_name}`} />
                      )}
                    </div>
                    {!readOnly && (
                      <div className="flex items-center gap-0.5">
                        <input className="w-[70px] rounded border border-stone px-1 py-0.5 text-sm" value={it.start_time ?? ''} placeholder="HH:MM" onChange={(e) => edit(it, { start_time: e.target.value })} aria-label="Start time" />
                        <button className="btn-ghost p-1.5" onClick={() => move(it, -1)} disabled={idx === 0} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                        <button className="btn-ghost p-1.5" onClick={() => move(it, 1)} disabled={idx === list.length - 1} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                        <select className="rounded border border-stone px-1 py-0.5 text-sm" value={it.day_number} onChange={(e) => setDay(it, Number(e.target.value))} aria-label="Move to day">
                          {Array.from({ length: maxDay }, (_, k) => <option key={k} value={k + 1}>Day {k + 1}</option>)}
                        </select>
                        <button className="btn-ghost p-1.5 hover:text-kumkum" onClick={() => remove(it)} aria-label={`Remove ${it.place_name}`}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {!readOnly && (adding === d + 1 ? <AddStop day={d + 1} onAdd={(it) => { update([...items, it]); setAdding(null); }} onCancel={() => setAdding(null)} /> : (
            <button className="btn-ghost btn-sm mt-2" onClick={() => setAdding(d + 1)}><Plus className="h-4 w-4" /> Add a stop to day {d + 1}</button>
          ))}
        </section>
      ))}
      {!readOnly && <button className="btn-outline btn-sm" onClick={() => update(items, maxDay + 1)}><Plus className="h-4 w-4" /> Add a day</button>}
    </div>
  );
}

function AddStop({ day, onAdd, onCancel }: { day: number; onAdd: (i: Item) => void; onCancel: () => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [custom, setCustom] = useState('');
  const search = async (v: string) => {
    setQ(v);
    if (v.trim().length < 2) return setResults([]);
    const r = await api(`/temples?q=${encodeURIComponent(v)}&pageSize=6`).catch(() => ({ temples: [] }));
    setResults(r.temples);
  };
  return (
    <div className="mt-2 rounded-xl border border-stone bg-white p-3">
      <label className="label" htmlFor={`add-${day}`}>Add a temple</label>
      <input id={`add-${day}`} className="field" value={q} onChange={(e) => search(e.target.value)} placeholder="Search temples" />
      <ul className="mt-1">
        {results.map((t) => (
          <li key={t.id}><button className="w-full rounded px-2 py-1.5 text-left hover:bg-surface" onClick={() => onAdd({ day_number: day, item_type: 'TEMPLE', temple_id: t.id, temple_slug: t.slug, place_name: t.name, duration_minutes: t.typical_visit_minutes, notes: 'Added by you — check timings before visiting.' })}>{t.name} <span className="text-sm text-muted">{t.city_name}</span></button></li>
        ))}
      </ul>
      <label className="label mt-3" htmlFor={`custom-${day}`}>Or add your own stop</label>
      <div className="flex gap-2">
        <input id={`custom-${day}`} className="field" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Ganga aarti at Dashashwamedh Ghat" />
        <button className="btn-ink" disabled={!custom.trim()} onClick={() => onAdd({ day_number: day, item_type: 'CUSTOM', place_name: custom.trim() })}>Add</button>
      </div>
      <button className="btn-ghost btn-sm mt-2" onClick={onCancel}>Cancel</button>
    </div>
  );
}
