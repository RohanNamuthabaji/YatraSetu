import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, LocateFixed, Navigation } from 'lucide-react';
import { MapView, type MapMarker } from '../components/MapView';
import { Notice, PageHeader, Spinner, VerificationBadge } from '../components/ui';
import { api } from '../lib/api';
import { useApi, useGeolocation } from '../lib/hooks';
import { cx } from '../lib/utils';

const CATS: [string, string, string][] = [['TEMPLE', 'Temples', '#e8a33d'], ['HOSPITAL', 'Hospitals', '#c2362b'], ['POLICE', 'Police', '#2c3660'], ['ATM', 'ATMs', '#2f7d5b'], ['HOTEL', 'Hotels', '#7a5ca8'], ['RESTAURANT', 'Restaurants', '#b8771a'], ['PHARMACY', 'Pharmacies', '#c2362b'], ['TOILETS', 'Toilets', '#5d6478']];

export default function MapPage() {
  const [sp] = useSearchParams();
  const all = useApi<{ temples: any[] }>('/maps/markers');
  const geo = useGeolocation();
  const initial = sp.get('lat') && sp.get('lng') ? { lat: Number(sp.get('lat')), lng: Number(sp.get('lng')) } : null;
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(initial);
  const [cat, setCat] = useState<string | null>(null);
  const [nearby, setNearby] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [route, setRoute] = useState<any>(null);
  const [q, setQ] = useState('');

  useEffect(() => { if (geo.pos) setCenter(geo.pos); }, [geo.pos]);
  useEffect(() => {
    if (!center || !cat) return;
    setLoading(true);
    api(`/maps/nearby?lat=${center.lat}&lng=${center.lng}&category=${cat}&radiusM=${cat === 'TEMPLE' ? 50000 : 3000}`)
      .then(setNearby).catch((e) => setNearby({ error: e.message })).finally(() => setLoading(false));
  }, [center, cat]);

  const showRoute = async (to: { latitude: number; longitude: number; name: string }) => {
    if (!geo.pos) { geo.request(); return; }
    const r = await api(`/maps/route?fromLat=${geo.pos.lat}&fromLng=${geo.pos.lng}&toLat=${to.latitude}&toLng=${to.longitude}&name=${encodeURIComponent(to.name)}`);
    setRoute({ ...r, name: to.name });
  };

  const filtered = useMemo(() => (all.data?.temples ?? []).filter((t) => !q || `${t.name} ${t.city_name} ${t.state_name} ${t.main_deity}`.toLowerCase().includes(q.toLowerCase())), [all.data, q]);
  const places = [...(nearby?.curated ?? []), ...(nearby?.live ?? [])];
  const color = CATS.find((c) => c[0] === cat)?.[2];

  const markers: MapMarker[] = [
    ...filtered.map((t) => ({ id: `t${t.id}`, lat: t.latitude, lng: t.longitude, color: '#e8a33d', popup: (
      <div className="text-[14px]">
        <strong>{t.name}</strong><br />{t.city_name}, {t.state_name}<br />
        <Link to={`/temples/${t.slug}`}>Open temple</Link> · <button className="underline" onClick={() => { setSelected(t); showRoute(t); }}>Route from me</button>
      </div>
    ) })),
    ...(cat && cat !== 'TEMPLE' ? places.map((p, i) => ({ id: `p${i}`, lat: p.latitude, lng: p.longitude, color, radius: 6, popup: <span><strong>{p.name}</strong><br />~{p.distanceKm} km</span> })) : []),
    ...(geo.pos ? [{ id: 'me', lat: geo.pos.lat, lng: geo.pos.lng, color: '#2f7d5b', radius: 9, popup: 'You are here' }] : []),
  ];

  return (
    <div>
      <PageHeader title="Map and transport" intro="See temples across India, find services near you and open directions in your maps app.">
        <button className="btn-ink" onClick={geo.request} disabled={geo.status === 'asking'}><LocateFixed className="h-4 w-4" /> {geo.status === 'asking' ? 'Locating…' : 'Use my location'}</button>
      </PageHeader>
      {geo.status === 'denied' && <Notice tone="warn" className="mb-4">Location permission was denied. You can still browse the map and search temples.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <section className="map-atlas-stage" aria-label="Interactive temple and services map">
            <div className="map-atlas-topline">
              <div>
                <span className="map-atlas-kicker">YatraSetu · India atlas</span>
                <h2>Explore the sacred landscape</h2>
              </div>
              <span className="map-atlas-count">{filtered.length} temple locations</span>
            </div>
            <div className="map-atlas-mapwell">
              <div className="map-atlas-plinth map-atlas-plinth-back" />
              <div className="map-atlas-plinth map-atlas-plinth-front" />
              <MapView
                className="h-[60vh] min-h-[380px] map-atlas-leaflet"
                center={center ? [center.lat, center.lng] : [22.5, 79]}
                zoom={center ? 12 : 5}
                markers={markers}
                route={route?.route.geometry}
                fit={!!route || (!!cat && places.length > 0)}
              />
            </div>
            <div className="map-atlas-footline"><span><i className="map-atlas-dot temple" /> Temples</span><span><i className="map-atlas-dot visitor" /> Your location</span><span>Drag to explore · Zoom to discover</span></div>
          </section>
          {route && (
            <div className="panel mt-3 p-4">
              <p className="font-semibold">Route to {route.name}</p>
              <p className="text-ink-2">About {route.route.distanceKm} km, roughly {Math.round(route.route.durationMin / 6) / 10} hours by road.</p>
              <p className="text-xs text-muted">{route.route.source}. Estimate only — not live traffic.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="btn-primary btn-sm" href={route.links.googleMaps} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" /> Navigate in Google Maps</a>
                <a className="btn-outline btn-sm" href={route.links.uber} target="_blank" rel="noreferrer">Uber <ExternalLink className="h-3.5 w-3.5" /></a>
                <a className="btn-outline btn-sm" href={route.links.ola} target="_blank" rel="noreferrer">Ola <ExternalLink className="h-3.5 w-3.5" /></a>
                <a className="btn-outline btn-sm" href={route.links.rapido} target="_blank" rel="noreferrer">Rapido <ExternalLink className="h-3.5 w-3.5" /></a>
              </div>
              <p className="mt-2 text-xs text-muted">{route.links.note}</p>
            </div>
          )}
        </div>

        <aside className="space-y-5">
          <section>
            <h2 className="text-lg">Near {center ? (geo.pos ? 'you' : 'this point') : 'you'}</h2>
            {!center && <p className="text-sm text-muted">Share your location to search nearby services.</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CATS.map(([k, l]) => <button key={k} disabled={!center} className={cx('chip disabled:opacity-50', cat === k && 'chip-on')} onClick={() => setCat(k)}>{l}</button>)}
            </div>
            {loading && <Spinner label="Searching" />}
            {nearby?.liveError && <Notice tone="warn" className="mt-2">{nearby.liveError} <a className="underline" href={nearby.fallbackSearchUrl} target="_blank" rel="noreferrer">Search on Google Maps</a></Notice>}
            {cat && !loading && (
              <ul className="mt-2 max-h-80 divide-y divide-stone overflow-y-auto rounded-xl border border-stone bg-white">
                {places.length === 0 && <li className="p-3 text-sm text-muted">Nothing found nearby.</li>}
                {places.map((p, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-[15px]">
                    <div className="min-w-0"><div className="truncate font-medium">{p.slug ? <Link to={`/temples/${p.slug}`} className="hover:underline">{p.name}</Link> : p.name}</div><div className="text-xs text-muted">~{p.distanceKm} km · {p.source}</div></div>
                    <button className="btn-ghost btn-sm" onClick={() => showRoute(p)} aria-label={`Route to ${p.name}`}><Navigation className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            {nearby?.notice && cat && <p className="mt-1 text-xs text-muted">{nearby.notice}</p>}
          </section>

          <section>
            <h2 className="text-lg">All temples</h2>
            <input className="field mt-2" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, city or deity" aria-label="Filter temples" />
            <ul className="mt-2 max-h-80 divide-y divide-stone overflow-y-auto rounded-xl border border-stone bg-white">
              {filtered.map((t) => (
                <li key={t.id} className={cx('px-3 py-2', selected?.id === t.id && 'bg-marigold-soft/50')}>
                  <button className="w-full text-left" onClick={() => { setSelected(t); setCenter({ lat: t.latitude, lng: t.longitude }); setRoute(null); }}>
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{t.name}</span><VerificationBadge status={t.verification_status} compact /></div>
                    <div className="text-xs text-muted">{t.city_name}, {t.state_name}</div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
