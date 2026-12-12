import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, CalendarDays, Trash2 } from 'lucide-react';
import { TempleCard } from '../components/TempleCard';
import { EmptyState, ErrorState, Spinner, Tabs, useToast } from '../components/ui';
import { PhraseCard } from '../components/Phrase';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { fmtDate, sentence } from '../lib/utils';
import { StatusPill } from './LostFoundCase';

type Tab = 'overview' | 'saved' | 'visited' | 'plans' | 'festivals' | 'cases' | 'phrases' | 'ai';
const ACTION_LABEL: Record<string, string> = {
  VIEW_TEMPLE: 'Viewed', SAVE_TEMPLE: 'Saved', MARK_VISITED: 'Marked visited', PLAN_CREATED: 'Created a plan', PLAN_UPDATED: 'Updated a plan', SEARCH: 'Searched',
  AI_QUESTION: 'Asked Yatra AI', REVIEW: 'Reviewed', REPORT: 'Reported information', LF_CASE_CREATED: 'Filed a lost & found report', FESTIVAL_SAVED: 'Saved a festival',
  PHRASE_SAVED: 'Saved a phrase', PROFILE_UPDATED: 'Updated profile', TRANSLATE: 'Translated text', SCAN: 'Scanned an image', REGISTER: 'Joined the application', PHRASE_VIEWED: 'Viewed phrases',
};

export default function MyYatra() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('overview');
  const { data, error, loading, reload } = useApi<any>('/me/dashboard');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const d = data;

  return (
    <div>
      <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl md:text-4xl">Namaste, {user!.full_name.split(' ')[0]}</h1>
          <p className="text-muted">{d.stats.visited} temples visited across {d.stats.states_visited} states, {d.stats.saved} saved, {d.stats.plans} plans.</p>
        </div>
        <Link to="/profile" className="btn-outline">Profile settings</Link>
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'saved', label: 'Saved', count: d.savedTemples.length }, { id: 'visited', label: 'Visited', count: d.visitedTemples.length },
        { id: 'plans', label: 'Itineraries', count: d.itineraries.length }, { id: 'festivals', label: 'Festivals', count: d.festivalReminders.length },
        { id: 'cases', label: 'Lost & found', count: d.lostFoundCases.length }, { id: 'phrases', label: 'Phrases', count: d.savedPhrases.length }, { id: 'ai', label: 'Yatra AI', count: d.conversations.length },
      ]} />

      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-6">
            <section>
              <h2 className="mb-2 text-xl">Upcoming pilgrimages</h2>
              {d.upcoming.length === 0 ? <EmptyState title="No upcoming trips" action={<Link to="/plan" className="btn-primary btn-sm">Plan a yatra</Link>} /> : (
                <ul className="space-y-2">{d.upcoming.map((i: any) => <li key={i.id}><Link to={`/plan/${i.id}`} className="flex items-center justify-between rounded-xl border border-stone bg-white px-4 py-3 hover:border-ink-3"><span><span className="font-semibold">{i.title}</span><span className="block text-sm text-muted">{i.destination}, {i.days} days, {i.temple_count} temples</span></span><span className="font-display text-lg">{fmtDate(i.start_date, { day: 'numeric', month: 'short' })}</span></Link></li>)}</ul>
              )}
            </section>
            <section>
              <h2 className="mb-2 text-xl">Festival reminders</h2>
              {d.festivalReminders.length === 0 ? <p className="text-muted">None yet. <Link to="/festivals" className="underline">Browse festivals</Link></p> : (
                <ul className="space-y-1.5">{d.festivalReminders.slice(0, 4).map((f: any) => <li key={f.id} className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-marigold-deep" /> <span className="font-medium">{f.name}</span> <span className="text-sm text-muted">{fmtDate(f.start_date)}{f.date_status !== 'CONFIRMED' ? ' (unconfirmed)' : ''}</span></li>)}</ul>
              )}
            </section>
            {d.lostFoundCases.some((c: any) => !['RETURNED', 'CLOSED'].includes(c.status)) && (
              <section>
                <h2 className="mb-2 text-xl">Open lost & found cases</h2>
                <ul className="space-y-2">{d.lostFoundCases.filter((c: any) => !['RETURNED', 'CLOSED'].includes(c.status)).map((c: any) => <li key={c.id}><Link to={`/lost-found/${c.id}`} className="flex items-center justify-between rounded-xl border border-stone bg-white px-4 py-2.5"><span>{c.item_name} <span className="text-sm text-muted">{c.case_code}</span></span><StatusPill status={c.status} /></Link></li>)}</ul>
              </section>
            )}
          </div>
          <section className="panel h-fit p-4">
            <h2 className="text-xl">Recent activity</h2>
            <ul className="mt-2 space-y-2 text-[15px]">
              {d.recentActivity.map((a: any) => (
                <li key={a.id} className="flex justify-between gap-3">
                  <span>{ACTION_LABEL[a.action] ?? sentence(a.action)} {a.entity_name && <strong>{a.entity_name}</strong>}{a.metadata?.q && <> “{a.metadata.q}”</>}</span>
                  <span className="shrink-0 text-xs text-muted">{fmtDate(a.created_at, { day: 'numeric', month: 'short' })}</span>
                </li>
              ))}
              {d.recentActivity.length === 0 && <li className="text-muted">Nothing yet.</li>}
            </ul>
          </section>
        </div>
      )}

      {tab === 'saved' && (d.savedTemples.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{d.savedTemples.map((t: any) => <TempleCard key={t.id} t={t} />)}</div> : <EmptyState title="No saved temples" action={<Link to="/explore" className="btn-primary btn-sm">Explore temples</Link>}>Tap “Save” on any temple to keep it here.</EmptyState>)}

      {tab === 'visited' && (d.visitedTemples.length ? (
        <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {d.visitedTemples.map((t: any) => <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><Link to={`/temples/${t.slug}`} className="font-semibold hover:underline">{t.name}</Link><div className="text-sm text-muted">{t.city_name}, {t.state_name}{t.visit_notes ? ` — ${t.visit_notes}` : ''}</div></div><span className="text-sm text-muted">{fmtDate(t.visited_on)}</span></li>)}
        </ul>
      ) : <EmptyState title="No visits recorded">Mark temples as visited to build your pilgrimage journal.</EmptyState>)}

      {tab === 'plans' && (
        <div>
          <Link to="/plan" className="btn-primary btn-sm mb-4">New itinerary</Link>
          {d.itineraries.length === 0 ? <EmptyState title="No itineraries yet" /> : (
            <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
              {d.itineraries.map((i: any) => <li key={i.id}><Link to={`/plan/${i.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface"><span><span className="font-semibold">{i.title}</span><span className="block text-sm text-muted">{i.destination}, {i.days} days{i.start_date ? `, from ${fmtDate(i.start_date)}` : ''}{i.shared ? ', shared' : ''}</span></span><span className="text-sm text-muted">Updated {fmtDate(i.updated_at)}</span></Link></li>)}
            </ul>
          )}
        </div>
      )}

      {tab === 'festivals' && (d.festivalReminders.length ? (
        <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {d.festivalReminders.map((f: any) => <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-3"><span><span className="font-semibold">{f.name}</span><span className="block text-sm text-muted">{f.temple_name}, {fmtDate(f.start_date)} ({f.date_status === 'CONFIRMED' ? 'confirmed' : 'not yet confirmed'})</span></span><span className="text-sm text-muted">{f.remind_days_before != null ? `Reminder ${f.remind_days_before} days before` : 'Saved'}</span></li>)}
        </ul>
      ) : <EmptyState title="No saved festivals" action={<Link to="/festivals" className="btn-primary btn-sm">Festival calendar</Link>} />)}

      {tab === 'cases' && (d.lostFoundCases.length ? (
        <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {d.lostFoundCases.map((c: any) => <li key={c.id}><Link to={`/lost-found/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface"><span><span className="font-semibold">{c.item_name}</span><span className="block text-sm text-muted">{c.case_code}, {c.case_type === 'LOST' ? 'lost' : 'found'}, updated {fmtDate(c.updated_at)}</span></span><StatusPill status={c.status} /></Link></li>)}
        </ul>
      ) : <EmptyState title="No lost & found reports" />)}

      {tab === 'phrases' && (d.savedPhrases.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.savedPhrases.map((p: any) => (
            <div key={p.id} className="relative">
              <PhraseCard phrase={{ id: p.phrase_id, english: p.english, text: p.translated, phonetic: p.phonetic, language_code: p.language_code }} locale={p.tts_locale} />
              <button className="absolute right-2 top-2 p-1.5 text-muted hover:text-kumkum" aria-label="Remove saved phrase" onClick={async () => { await api(`/language/saved-phrases/${p.id}`, { method: 'DELETE' }); toast('Removed'); reload(); }}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      ) : <EmptyState title="No saved phrases" action={<Link to="/talk" className="btn-primary btn-sm">Talk to Driver</Link>}>Save phrases you use often for one-tap access.</EmptyState>)}

      {tab === 'ai' && (d.conversations.length ? (
        <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
          {d.conversations.map((c: any) => <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><span className="flex items-center gap-2"><Bot className="h-4 w-4 text-muted" /> {c.title}</span><span className="text-sm text-muted">{c.message_count} messages, {fmtDate(c.updated_at)}</span></li>)}
          <li className="px-4 py-3"><Link to="/ai" className="underline">Open Yatra AI to continue a conversation</Link></li>
        </ul>
      ) : <EmptyState title="No conversations yet" action={<Link to="/ai" className="btn-primary btn-sm">Ask Yatra AI</Link>} />)}
    </div>
  );
}
