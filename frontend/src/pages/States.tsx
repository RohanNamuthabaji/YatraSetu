import { Link, useParams } from 'react-router-dom';
import { BackLink, ErrorState, PageHeader, Spinner } from '../components/ui';
import { TempleCard } from '../components/TempleCard';
import { useApi } from '../lib/hooks';

/** India → State/UT → City → Temple */
export default function States() {
  const { slug } = useParams();
  const all = useApi<{ states: any[] }>(slug ? null : '/geo/states');
  const one = useApi<{ state: any; cities: any[] }>(slug ? `/geo/states/${slug}` : null, [slug]);
  const temples = useApi<{ temples: any[] }>(slug ? `/temples?state=${slug}&pageSize=50&sort=name` : null, [slug]);

  if (!slug) {
    const byRegion = new Map<string, any[]>();
    for (const s of all.data?.states ?? []) byRegion.set(s.region, [...(byRegion.get(s.region) ?? []), s]);
    return (
      <div>
        <PageHeader title="Browse by state" intro="Choose a state or union territory, then a city, then a temple." />
        {all.loading && <Spinner />}
        {all.error && <ErrorState error={all.error} onRetry={all.reload} />}
        <div className="grid gap-8 md:grid-cols-2">
          {[...byRegion.entries()].map(([region, states]) => (
            <section key={region}>
              <h2 className="mb-2 text-xl">{region}</h2>
              <ul className="divide-y divide-stone rounded-[14px] border border-stone bg-white">
                {states.map((s) => (
                  <li key={s.slug}>
                    <Link to={`/states/${s.slug}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                      <span>
                        <span className="font-semibold">{s.name}</span> {s.kind === 'UT' && <span className="text-sm text-muted">(Union territory)</span>}
                        <span className="block text-sm text-muted line-clamp-1">{s.description}</span>
                      </span>
                      <span className="shrink-0 text-sm text-muted">{s.temple_count} temples</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <BackLink to="/states">All states</BackLink>
      {one.loading && <Spinner />}
      {one.error && <ErrorState error={one.error} onRetry={one.reload} />}
      {one.data && (
        <>
          <PageHeader title={one.data.state.name} intro={one.data.state.description} />
          <h2 className="mb-2 text-xl">Cities</h2>
          <div className="mb-8 flex flex-wrap gap-2">
            {one.data.cities.map((c) => (
              <Link key={c.slug} to={`/explore?state=${slug}&city=${c.slug}`} className="chip">{c.name} <span className="text-muted">{c.temple_count}</span></Link>
            ))}
          </div>
          <h2 className="mb-3 text-xl">Temples in {one.data.state.name}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {temples.data?.temples.map((t) => <TempleCard key={t.id} t={t} />)}
          </div>
        </>
      )}
    </div>
  );
}
