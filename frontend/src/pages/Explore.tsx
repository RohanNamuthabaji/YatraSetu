import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LocateFixed, SlidersHorizontal, X } from 'lucide-react';
import { TempleCard } from '../components/TempleCard';
import { EmptyState, ErrorState, Notice, PageHeader, Spinner } from '../components/ui';
import { useApi, useGeolocation } from '../lib/hooks';
import { cx } from '../lib/utils';

const FACILITIES: [string, string][] = [
  ['PARKING', 'Parking'], ['RESTROOM', 'Restrooms'], ['DRINKING_WATER', 'Drinking water'], ['WHEELCHAIR', 'Wheelchairs'],
  ['CLOAKROOM', 'Cloakroom'], ['LOCKER', 'Lockers'], ['PRASADAM', 'Prasadam'], ['MEDICAL', 'Medical aid'], ['ELDER_ASSIST', 'Elder assistance'],
];
const VSTAT: [string, string][] = [['VERIFIED_OFFICIAL', 'Verified'], ['RECENTLY_UPDATED', 'Recently updated'], ['PENDING_VERIFICATION', 'Not yet verified'], ['REPORTED_OUTDATED', 'Reported outdated']];

export default function Explore() {
  const [sp, setSp] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);
  const [qInput, setQInput] = useState(sp.get('q') ?? '');
  const geo = useGeolocation();
  const states = useApi<{ states: any[] }>('/geo/states');
  const cities = useApi<{ cities: any[] }>(sp.get('state') ? `/geo/cities?state=${sp.get('state')}` : null, [sp.get('state')]);
  const deities = useApi<{ deities: any[] }>('/geo/deities');

  const set = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp);
    if (v === null || v === '') n.delete(k);
    else n.set(k, v);
    if (k !== 'page') n.delete('page');
    if (k === 'state') n.delete('city');
    setSp(n, { replace: true });
  };
  const toggleList = (k: string, v: string) => {
    const cur = new Set((sp.get(k) ?? '').split(',').filter(Boolean));
    if (cur.has(v)) cur.delete(v);
    else cur.add(v);
    set(k, [...cur].join(','));
  };

  useEffect(() => {
    if (geo.pos) {
      const n = new URLSearchParams(sp);
      n.set('lat', geo.pos.lat.toFixed(4));
      n.set('lng', geo.pos.lng.toFixed(4));
      n.set('sort', 'distance');
      if (!n.get('radiusKm')) n.set('radiusKm', '200');
      setSp(n, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.pos]);

  const query = useMemo(() => {
    const n = new URLSearchParams(sp);
    if (!n.get('pageSize')) n.set('pageSize', '12');
    return n.toString();
  }, [sp]);
  const list = useApi<{ temples: any[]; total: number; page: number; totalPages: number }>(`/temples?${query}`);
  const page = Number(sp.get('page') ?? 1);
  const facSel = new Set((sp.get('facilities') ?? '').split(',').filter(Boolean));
  const vSel = new Set((sp.get('verification') ?? '').split(',').filter(Boolean));
  const activeCount = ['state', 'city', 'deity', 'family', 'elderly', 'wheelchair', 'facilities', 'verification', 'verifiedOnly', 'lat'].filter((k) => sp.get(k)).length;

  const filters = (
    <div className="space-y-6">
      <div>
        <label className="label" htmlFor="f-state">State or union territory</label>
        <select id="f-state" className="field" value={sp.get('state') ?? ''} onChange={(e) => set('state', e.target.value)}>
          <option value="">All of India</option>
          {states.data?.states.map((s) => <option key={s.slug} value={s.slug}>{s.name} ({s.temple_count})</option>)}
        </select>
      </div>
      {sp.get('state') && (
        <div>
          <label className="label" htmlFor="f-city">City</label>
          <select id="f-city" className="field" value={sp.get('city') ?? ''} onChange={(e) => set('city', e.target.value)}>
            <option value="">All cities</option>
            {cities.data?.cities.map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.temple_count})</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="f-deity">Deity</label>
        <select id="f-deity" className="field" value={sp.get('deity') ?? ''} onChange={(e) => set('deity', e.target.value)}>
          <option value="">Any deity</option>
          {deities.data?.deities.map((d) => <option key={d.tag} value={d.tag}>{d.tag.replace(/-/g, ' ')} ({d.temple_count})</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="label">Near me</legend>
        {sp.get('lat') ? (
          <div className="space-y-2">
            <select className="field" value={sp.get('radiusKm') ?? '200'} onChange={(e) => set('radiusKm', e.target.value)} aria-label="Distance">
              {[10, 25, 50, 100, 200, 500, 1000].map((r) => <option key={r} value={r}>Within {r} km</option>)}
            </select>
            <button className="text-sm text-ink-3 underline" onClick={() => { const n = new URLSearchParams(sp); ['lat', 'lng', 'radiusKm'].forEach((k) => n.delete(k)); if (n.get('sort') === 'distance') n.delete('sort'); setSp(n); }}>Stop using my location</button>
          </div>
        ) : (
          <button className="btn-outline btn-sm w-full" onClick={geo.request} disabled={geo.status === 'asking'}>
            <LocateFixed className="h-4 w-4" /> {geo.status === 'asking' ? 'Finding you…' : 'Use my location'}
          </button>
        )}
        {geo.status === 'denied' && <p className="mt-1 text-sm text-kumkum">Location permission was denied.</p>}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="label">Suitable for</legend>
        {[['family', 'Families'], ['elderly', 'Elderly visitors'], ['wheelchair', 'Wheelchair users (full or partial access)']].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" className="h-4 w-4 accent-[#29443B]" checked={sp.get(k) === 'true'} onChange={(e) => set(k, e.target.checked ? 'true' : null)} /> {l}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="label">Facilities available</legend>
        <div className="flex flex-wrap gap-1.5">
          {FACILITIES.map(([k, l]) => (
            <button key={k} type="button" className={cx('chip text-[13px]', facSel.has(k) && 'chip-on')} onClick={() => toggleList('facilities', k)} aria-pressed={facSel.has(k)}>{l}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="label">Information status</legend>
        {VSTAT.map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" className="h-4 w-4 accent-[#29443B]" checked={vSel.has(k)} onChange={() => toggleList('verification', k)} /> {l}
          </label>
        ))}
        <label className="flex items-center gap-2 border-t border-stone pt-2 text-[15px]">
          <input type="checkbox" className="h-4 w-4 accent-[#29443B]" checked={sp.get('verifiedOnly') === 'true'} onChange={(e) => set('verifiedOnly', e.target.checked ? 'true' : null)} /> Only show verified information
        </label>
      </fieldset>
      {activeCount > 0 && <button className="btn-ghost btn-sm" onClick={() => setSp(new URLSearchParams(sp.get('q') ? { q: sp.get('q')! } : {}))}>Clear all filters</button>}
    </div>
  );

  return (
    <div>
      <PageHeader title="Explore temples" intro="Browse India by state, city and deity, or filter for what your group needs.">
        <Link to="/states" className="btn-outline">Browse by state</Link>
      </PageHeader>

      <form className="mb-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); set('q', qInput.trim()); }} role="search">
        <input className="field flex-1" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by temple, deity, city or state" aria-label="Search temples" />
        <button className="btn-ink">Search</button>
        <button type="button" className="btn-outline lg:hidden" onClick={() => setShowFilters(true)}>
          <SlidersHorizontal className="h-4 w-4" /> Filters{activeCount ? ` (${activeCount})` : ''}
        </button>
      </form>

      <div className="grid gap-8 lg:grid-cols-[270px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">{filters}</aside>
        {showFilters && (
          <div className="fixed inset-0 z-[900] bg-ink/40 lg:hidden" onClick={() => setShowFilters(false)}>
            <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl">Filters</h2>
                <button className="btn-ghost p-2" onClick={() => setShowFilters(false)} aria-label="Close filters"><X className="h-5 w-5" /></button>
              </div>
              {filters}
              <button className="btn-ink mt-6 w-full" onClick={() => setShowFilters(false)}>Show {list.data?.total ?? ''} temples</button>
            </div>
          </div>
        )}

        <section aria-live="polite">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] text-muted">{list.data ? `${list.data.total} temple${list.data.total === 1 ? '' : 's'}` : ''}{sp.get('q') ? ` matching “${sp.get('q')}”` : ''}</p>
            <label className="flex items-center gap-2 text-sm">
              Sort
              <select className="field w-auto py-1.5" value={sp.get('sort') ?? 'popular'} onChange={(e) => set('sort', e.target.value)}>
                <option value="popular">Most visited</option>
                <option value="rating">Highest rated</option>
                <option value="name">Name A–Z</option>
                {sp.get('lat') && <option value="distance">Nearest first</option>}
              </select>
            </label>
          </div>
          {sp.get('verifiedOnly') === 'true' && <Notice className="mb-3">Showing only records an administrator has confirmed against an official source.</Notice>}
          {list.loading && <Spinner label="Finding temples" />}
          {list.error && <ErrorState error={list.error} onRetry={list.reload} />}
          {list.data && !list.loading && list.data.temples.length === 0 && (
            <EmptyState title="No temples match these filters">Try removing a filter or widening the distance.</EmptyState>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {!list.loading && list.data?.temples.map((t) => <TempleCard key={t.id} t={t} />)}
          </div>
          {list.data && list.data.totalPages > 1 && (
            <nav className="mt-6 flex items-center justify-center gap-3" aria-label="Pagination">
              <button className="btn-outline btn-sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}><ChevronLeft className="h-4 w-4" /> Previous</button>
              <span className="text-sm text-muted">Page {page} of {list.data.totalPages}</span>
              <button className="btn-outline btn-sm" disabled={page >= list.data.totalPages} onClick={() => set('page', String(page + 1))}>Next <ChevronRight className="h-4 w-4" /></button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
