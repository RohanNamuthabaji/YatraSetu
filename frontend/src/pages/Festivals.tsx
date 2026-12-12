import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, CalendarPlus } from 'lucide-react';
import { TempleArt } from '../components/TempleArt';
import { EmptyState, ErrorState, PageHeader, Spinner, VerificationBadge, useToast } from '../components/ui';
import { api, apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { cx, fmtDate } from '../lib/utils';

const DATE_LABEL: Record<string, { text: string; cls: string }> = {
  CONFIRMED: { text: 'Date confirmed', cls: 'bg-tulsi-soft text-tulsi' },
  APPROXIMATE: { text: 'Approximate date', cls: 'bg-marigold-soft text-marigold-deep' },
  AWAITING_OFFICIAL: { text: 'Awaiting official date', cls: 'bg-[#efe9f7] text-dusk' },
};

function gcalLink(f: any) {
  const d = (s: string) => s.replace(/-/g, '');
  const end = new Date(`${f.end_date ?? f.start_date}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: `${f.name}${f.temple_name ? ` — ${f.temple_name}` : ''}`, dates: `${d(f.start_date)}/${end.toISOString().slice(0, 10).replace(/-/g, '')}`, details: `${f.description}${f.date_status !== 'CONFIRMED' ? ' (Date not yet confirmed — verify with the temple)' : ''}`, location: [f.temple_name, f.city_name, f.state_name].filter(Boolean).join(', ') });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export default function Festivals() {
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState('');
  const [q, setQ] = useState('');
  const states = useApi<{ states: any[] }>('/geo/states');
  const list = useApi<{ festivals: any[] }>(`/festivals?${new URLSearchParams({ ...(state ? { state } : {}), ...(q ? { q } : {}) })}`, [state, q, user?.id]);

  const grouped = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const f of list.data?.festivals ?? []) {
      const k = fmtDate(f.start_date, { month: 'long', year: 'numeric' });
      m.set(k, [...(m.get(k) ?? []), f]);
    }
    return [...m.entries()];
  }, [list.data]);

  const remind = async (f: any, days: number | null) => {
    if (!user) return toast('Log in to save festivals and get reminders', 'info');
    if (days === -1) { await api(`/festivals/${f.id}/reminder`, { method: 'DELETE' }); toast('Removed from your festivals'); }
    else { await api(`/festivals/${f.id}/reminder`, { method: 'PUT', body: { remindDaysBefore: days } }); toast(days === null ? 'Festival saved' : `We’ll remind you ${days} day${days === 1 ? '' : 's'} before`); }
    list.reload();
  };

  return (
    <div>
      <PageHeader title="Festival calendar" intro="Temple festivals across India. Most follow the lunar calendar, so we show whether each date is confirmed, approximate or awaiting an official announcement." />
      <div className="mb-6 flex flex-wrap gap-2">
        <select className="field w-auto" value={state} onChange={(e) => setState(e.target.value)} aria-label="State">
          <option value="">All states</option>
          {states.data?.states.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        </select>
        <input className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search festival or temple" aria-label="Search festivals" />
      </div>
      {list.loading && <Spinner />}
      {list.error && <ErrorState error={list.error} onRetry={list.reload} />}
      {list.data?.festivals.length === 0 && <EmptyState title="No upcoming festivals match" />}
      <div className="space-y-10">
        {grouped.map(([month, items]) => (
          <section key={month}>
            <h2 className="mb-3 text-2xl">{month}</h2>
            <div className="space-y-3">
              {items.map((f) => (
                <article key={f.id} className="panel grid gap-4 overflow-hidden sm:grid-cols-[160px_1fr]">
                  <TempleArt style={f.art_style ?? 'north'} seed={f.id + 2} className="h-28 w-full sm:h-full" />
                  <div className="p-4 sm:pl-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', DATE_LABEL[f.date_status].cls)}>{DATE_LABEL[f.date_status].text}</span>
                      <VerificationBadge status={f.verification_status} compact />
                    </div>
                    <h3 className="mt-1 text-xl">{f.name}</h3>
                    <p className="text-ink-2">{fmtDate(f.start_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}{f.end_date && f.end_date !== f.start_date ? ` – ${fmtDate(f.end_date)}` : ''}{f.temple_name && <>, <Link to={`/temples/${f.temple_slug}`} className="underline">{f.temple_name}</Link></>}{f.city_name ? `, ${f.city_name}` : ''}</p>
                    <p className="mt-1 text-[15px]">{f.description}</p>
                    {f.special_timings && <p className="mt-1 text-sm text-muted">{f.special_timings}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {f.saved ? (
                        <>
                          <label className="flex items-center gap-1 text-sm"><Bell className="h-4 w-4 text-marigold-deep" />
                            <select className="rounded border border-stone px-1 py-1 text-sm" value={f.remind_days_before ?? ''} onChange={(e) => remind(f, e.target.value === '' ? null : Number(e.target.value))} aria-label="Reminder">
                              <option value="">Saved, no reminder</option>
                              {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>Remind {d} day{d > 1 ? 's' : ''} before</option>)}
                            </select>
                          </label>
                          <button className="btn-ghost btn-sm" onClick={() => remind(f, -1)}><BellOff className="h-4 w-4" /> Remove</button>
                        </>
                      ) : <button className="btn-outline btn-sm" onClick={() => remind(f, 7)}><Bell className="h-4 w-4" /> Save and remind me</button>}
                      <a className="btn-ghost btn-sm" href={apiUrl(`/festivals/${f.id}/ics`)}><CalendarPlus className="h-4 w-4" /> Add to calendar (.ics)</a>
                      <a className="btn-ghost btn-sm" href={gcalLink(f)} target="_blank" rel="noreferrer">Google Calendar</a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
