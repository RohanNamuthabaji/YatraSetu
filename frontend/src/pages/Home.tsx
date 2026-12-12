import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, Camera, CreditCard, Languages, LifeBuoy, MessagesSquare, PackageSearch, Search, ShieldCheck, Utensils } from 'lucide-react';
import { TempleCard } from '../components/TempleCard';
import { TempleDiorama } from '../components/TempleDiorama';
import { ErrorState, Spinner } from '../components/ui';
import { useApi } from '../lib/hooks';
import { fmtDate } from '../lib/utils';

const ROUTES = [
  { title: 'Char Dham of Uttarakhand', area: 'Uttarakhand', days: 4, note: 'Seasonal Himalayan shrines — Kedarnath and Badrinath. Registration required.' },
  { title: 'Temple trail of Tamil Nadu', area: 'Tamil Nadu', days: 4, note: 'Thanjavur, Srirangam, Madurai and Rameswaram.' },
  { title: 'Kashi and Ayodhya', area: 'Varanasi', days: 3, note: 'The Ganga ghats, Kashi Vishwanath and Ram Janmabhoomi.' },
  { title: 'Odisha coast', area: 'Odisha', days: 2, note: 'Jagannath Puri and the Konark Sun Temple.' },
  { title: 'Kerala temple towns', area: 'Kerala', days: 3, note: 'Padmanabhaswamy, Guruvayur and seasonal Sabarimala.' },
];

const TOOLS = [
  { to: '/talk', icon: MessagesSquare, title: 'Talk to Driver', text: 'Show ready phrases in the local language' },
  { to: '/translate', icon: Languages, title: 'Translator', text: 'Translate and hear pronunciation' },
  { to: '/scan', icon: Camera, title: 'Scan & Understand', text: 'Read signboards, notices and menus' },
  { to: '/lost-found', icon: PackageSearch, title: 'Lost & Found', text: 'Report or find belongings' },
  { to: '/payment-help', icon: CreditCard, title: 'Payment help', text: 'UPI, cash and cards explained' },
  { to: '/food', icon: Utensils, title: 'Food helper', text: 'Menus, diets and allergy phrases' },
];

export default function Home() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState('');
  const featured = useApi<{ temples: any[] }>('/temples/featured');
  const states = useApi<{ states: any[] }>('/geo/states');
  const festivals = useApi<{ festivals: any[] }>('/festivals');
  const ann = useApi<{ announcements: any[] }>('/announcements');

  return (
    <div className="-mt-6">
      {/* Hero */}
      <section className="heritage-depth relative -mx-4 overflow-hidden bg-ink px-4 pt-12 text-white md:pt-16">
        <div className="mx-auto grid max-w-7xl items-center gap-8 lg:grid-cols-[1.08fr_.92fr] lg:gap-4">
          <div className="relative z-10 max-w-3xl card-enter">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[.2em] text-[#F0C9B7]">A thoughtful way to travel India</p>
            <h1 className="max-w-3xl text-[42px] leading-[1.02] text-white md:text-[68px]">Every journey has a story. <span className="text-[#E7B39A]">Find yours.</span></h1>
            <p className="mt-5 max-w-xl text-[17px] text-white/80 md:text-[18px]">Discover sacred places, plan meaningful journeys and travel with the details you need — thoughtfully brought together in one companion.</p>
            <form className="mt-7 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); nav(`/explore${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); }} role="search">
              <label className="flex flex-1 items-center gap-2 px-3">
                <Search className="h-5 w-5 text-muted" />
                <span className="sr-only">Search temples, deities or places</span>
                <input value={q} onChange={(e) => setQ(e.target.value)} className="w-full bg-transparent py-3 text-[17px] text-ink outline-none placeholder:text-muted" placeholder="Temple, deity, city or state — e.g. Madurai, Shiva" />
              </label>
              <button className="btn-primary px-6 py-3 text-base">Search temples</button>
            </form>
            <div className="mt-7 flex items-center gap-3 text-xs uppercase tracking-[.22em] text-white/55"><span className="h-px w-10 bg-[#E7B39A]"/> Discover • Plan • Belong</div>
          </div>
          <div className="relative z-0 mx-auto w-full max-w-[590px] card-enter lg:-my-8"><TempleDiorama /></div>
        </div>
        <div className="pointer-events-none absolute bottom-0 left-0 h-px w-full bg-gradient-to-r from-transparent via-white/35 to-transparent" />
      </section>

      {ann.data?.announcements?.[0] && (
        <div className="mt-6 rounded-xl border border-marigold/40 bg-marigold-soft px-4 py-3 text-[15px]">
          <strong>{ann.data.announcements[0].title}.</strong> {ann.data.announcements[0].body}
        </div>
      )}

      {/* Tools */}
      <section className="mt-10">
        <h2 className="text-2xl">Travel tools for the road</h2>
        <div className="mt-4 grid gap-px overflow-hidden rounded-[14px] border border-stone bg-stone sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <Link key={t.to} to={t.to} className="flex items-start gap-3 bg-white p-4 hover:bg-surface">
              <t.icon className="mt-0.5 h-6 w-6 text-marigold-deep" />
              <span>
                <span className="block font-semibold">{t.title}</span>
                <span className="text-[15px] text-muted">{t.text}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Popular temples */}
      <section className="mt-12">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl">Popular temples</h2>
          <Link to="/explore" className="text-[15px] font-medium text-ink-3 hover:underline">See all temples</Link>
        </div>
        {featured.loading && <Spinner />}
        {featured.error && <ErrorState error={featured.error} onRetry={featured.reload} />}
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.data?.temples.map((t) => <TempleCard key={t.id} t={t} compact />)}
        </div>
      </section>

      <div className="mt-12 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        {/* Explore by state */}
        <section>
          <h2 className="text-2xl">Explore by state</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {states.data?.states.filter((s) => s.temple_count > 0).map((s) => (
              <Link key={s.slug} to={`/states/${s.slug}`} className="chip">
                {s.name} <span className="text-muted">{s.temple_count}</span>
              </Link>
            ))}
          </div>

          <h2 className="mt-10 text-2xl">Pilgrimage routes to start from</h2>
          <ul className="mt-4 divide-y divide-stone rounded-[14px] border border-stone bg-white">
            {ROUTES.map((r) => (
              <li key={r.title}>
                <Link to={`/plan?destination=${encodeURIComponent(r.area)}&days=${r.days}`} className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-surface">
                  <span>
                    <span className="block font-semibold">{r.title}</span>
                    <span className="text-[15px] text-muted">{r.note}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-sm">{r.days} days</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Festivals + AI */}
        <section>
          <div className="flex items-end justify-between">
            <h2 className="text-2xl">Upcoming festivals</h2>
            <Link to="/festivals" className="text-[15px] font-medium text-ink-3 hover:underline">Calendar</Link>
          </div>
          <ol className="mt-4 space-y-3">
            {festivals.data?.festivals.slice(0, 5).map((f) => (
              <li key={f.id} className="flex gap-3">
                <div className="w-14 shrink-0 rounded-lg border border-stone bg-white py-1 text-center leading-tight">
                  <div className="text-xs text-muted">{fmtDate(f.start_date, { month: 'short' })}</div>
                  <div className="font-display text-xl font-semibold">{fmtDate(f.start_date, { day: 'numeric' })}</div>
                </div>
                <div>
                  <div className="font-semibold">{f.name}</div>
                  <div className="text-sm text-muted">
                    {f.temple_name ?? f.state_name}, {f.date_status === 'CONFIRMED' ? 'confirmed date' : f.date_status === 'APPROXIMATE' ? 'approximate date' : 'awaiting official date'}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 rounded-[14px] bg-ink-2 p-5 text-white">
            <div className="flex items-center gap-2 font-display text-xl font-semibold"><Bot className="h-6 w-6 text-marigold" /> Ask Yatra AI</div>
            <p className="mt-1 text-[15px] text-white/75">Answers are based on the temple records and their available source information.</p>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); nav(`/ai${ask.trim() ? `?q=${encodeURIComponent(ask.trim())}` : ''}`); }}>
              <input className="field flex-1" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="What should I wear at Guruvayur?" aria-label="Ask Yatra AI" />
              <button className="btn-primary">Ask</button>
            </form>
          </div>
        </section>
      </div>

      {/* Safety */}
      <section className="mt-12 grid gap-4 rounded-[14px] border border-kumkum/25 bg-kumkum-soft/50 p-5 md:grid-cols-[auto_1fr_auto] md:items-center">
        <LifeBuoy className="h-9 w-9 text-kumkum" />
        <div>
          <h2 className="text-xl">Lost, unwell or unsure?</h2>
          <p className="text-[15px] text-ink-2">Dial <a href="tel:112" className="font-semibold text-kumkum">112</a> for any emergency. Find nearby police and hospitals, show a help message in the local language, or check whether a booking site is official.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/safety" className="btn-danger">Get help now</Link>
          <Link to="/safety#official" className="btn-outline"><ShieldCheck className="h-4 w-4" /> Is this official?</Link>
        </div>
      </section>
    </div>
  );
}
