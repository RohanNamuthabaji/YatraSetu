/**
 * Maps & transport provider.
 * - Nearby services: curated DB places + optional live lookup from OpenStreetMap (Overpass API, free, no key).
 *   With MAPS_PROVIDER=google and a key, Google Places Nearby Search is used for the live lookup.
 * - Routes: OSRM public demo server (OpenStreetMap) with straight-line fallback.
 * - Ride-hailing: deep links only. YatraSetu does NOT book rides or show live vehicle availability.
 */
import { config } from '../config.js';
import { haversineKm, roadKmEstimate, travelMinutesEstimate } from '../utils/geo.js';

export type NearbyCategory = 'HOSPITAL' | 'POLICE' | 'ATM' | 'HOTEL' | 'RESTAURANT' | 'TEMPLE' | 'PHARMACY' | 'TOILETS';

export interface NearbyPlace {
  name: string;
  category: NearbyCategory | string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  address?: string | null;
  phone?: string | null;
  source: string;
}

const OSM_FILTERS: Record<NearbyCategory, string[]> = {
  HOSPITAL: ['node["amenity"="hospital"]', 'way["amenity"="hospital"]', 'node["amenity"="clinic"]'],
  POLICE: ['node["amenity"="police"]', 'way["amenity"="police"]'],
  ATM: ['node["amenity"="atm"]', 'node["amenity"="bank"]["atm"="yes"]'],
  HOTEL: ['node["tourism"="hotel"]', 'node["tourism"="guest_house"]', 'way["tourism"="hotel"]'],
  RESTAURANT: ['node["amenity"="restaurant"]', 'node["amenity"="fast_food"]'],
  TEMPLE: ['node["amenity"="place_of_worship"]["religion"="hindu"]', 'way["amenity"="place_of_worship"]["religion"="hindu"]'],
  PHARMACY: ['node["amenity"="pharmacy"]'],
  TOILETS: ['node["amenity"="toilets"]'],
};
const GOOGLE_TYPES: Record<NearbyCategory, string> = {
  HOSPITAL: 'hospital', POLICE: 'police', ATM: 'atm', HOTEL: 'lodging', RESTAURANT: 'restaurant', TEMPLE: 'hindu_temple', PHARMACY: 'pharmacy', TOILETS: 'point_of_interest',
};

const cache = new Map<string, { at: number; data: NearbyPlace[] }>();
const CACHE_MS = 10 * 60 * 1000;

export async function liveNearby(lat: number, lng: number, category: NearbyCategory, radiusM = 3000): Promise<{ places: NearbyPlace[]; source: string; error?: string }> {
  if (!config.maps.nearbyLive) return { places: [], source: 'disabled', error: 'Live nearby lookup is disabled (NEARBY_LIVE_LOOKUP=false).' };
  const key = `${category}:${lat.toFixed(3)}:${lng.toFixed(3)}:${radiusM}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { places: hit.data, source: hit.data[0]?.source ?? 'cache' };

  try {
    let places: NearbyPlace[] = [];
    let source: string;
    if (config.maps.provider === 'google' && config.maps.googleKey) {
      source = 'Google Places';
      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${radiusM}&type=${GOOGLE_TYPES[category]}&key=${encodeURIComponent(config.maps.googleKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const body: any = await res.json();
      places = (body.results ?? []).map((p: any) => ({
        name: p.name, category, latitude: p.geometry.location.lat, longitude: p.geometry.location.lng,
        distanceKm: Math.round(haversineKm(lat, lng, p.geometry.location.lat, p.geometry.location.lng) * 10) / 10,
        address: p.vicinity ?? null, source,
      }));
    } else {
      source = 'OpenStreetMap contributors (live via Overpass)';
      const filters = OSM_FILTERS[category].map((f) => `${f}(around:${radiusM},${lat},${lng});`).join('');
      const q = `[out:json][timeout:10];(${filters});out center 40;`;
      const res = await fetch(config.maps.overpassUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'YatraSetu/1.0 (pilgrimage travel app)' },
        body: `data=${encodeURIComponent(q)}`,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
      const body: any = await res.json();
      places = (body.elements ?? [])
        .map((e: any) => {
          const plat = e.lat ?? e.center?.lat;
          const plng = e.lon ?? e.center?.lon;
          if (plat == null || plng == null) return null;
          const tags = e.tags ?? {};
          const addr = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(', ');
          return {
            name: tags.name ?? tags['name:en'] ?? `Unnamed ${category.toLowerCase()}`,
            category, latitude: plat, longitude: plng,
            distanceKm: Math.round(haversineKm(lat, lng, plat, plng) * 10) / 10,
            address: addr || null, phone: tags.phone ?? tags['contact:phone'] ?? null, source,
          } as NearbyPlace;
        })
        .filter(Boolean) as NearbyPlace[];
    }
    places.sort((a, b) => a.distanceKm - b.distanceKm);
    places = places.slice(0, 20);
    cache.set(key, { at: Date.now(), data: places });
    return { places, source };
  } catch (err) {
    return { places: [], source: 'unavailable', error: `Live lookup unavailable: ${(err as Error).message}` };
  }
}

export interface RouteResult {
  geometry: [number, number][]; // [lat, lng]
  distanceKm: number;
  durationMin: number;
  source: string;
  isEstimate: boolean;
}

export async function route(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<RouteResult> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'YatraSetu/1.0' } });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const body: any = await res.json();
    const r = body.routes?.[0];
    if (!r) throw new Error('no route');
    return {
      geometry: r.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]),
      distanceKm: Math.round((r.distance / 1000) * 10) / 10,
      durationMin: Math.round(r.duration / 60),
      source: 'OSRM demo server (OpenStreetMap data) — typical road time without live traffic',
      isEstimate: true,
    };
  } catch {
    const straight = haversineKm(from.lat, from.lng, to.lat, to.lng);
    const road = roadKmEstimate(straight);
    return {
      geometry: [[from.lat, from.lng], [to.lat, to.lng]],
      distanceKm: road,
      durationMin: travelMinutesEstimate(road),
      source: 'Straight-line estimate (routing service unavailable)',
      isEstimate: true,
    };
  }
}

export function directionLinks(dest: { lat: number; lng: number; name: string }, origin?: { lat: number; lng: number }) {
  const d = `${dest.lat},${dest.lng}`;
  const name = encodeURIComponent(dest.name);
  return {
    googleMaps: `https://www.google.com/maps/dir/?api=1&destination=${d}${origin ? `&origin=${origin.lat},${origin.lng}` : ''}`,
    googleMapsSearch: `https://www.google.com/maps/search/?api=1&query=${name}%20${d}`,
    openStreetMap: `https://www.openstreetmap.org/directions?to=${d}${origin ? `&from=${origin.lat},${origin.lng}` : ''}`,
    uber: `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${dest.lat}&dropoff[longitude]=${dest.lng}&dropoff[nickname]=${name}`,
    ola: `https://book.olacabs.com/?drop_lat=${dest.lat}&drop_lng=${dest.lng}&drop_name=${name}`,
    rapido: 'https://www.rapido.bike/',
    note: 'These links open the external app or website. YatraSetu does not book rides, show live vehicle availability or process payments. Rapido does not support pre-filled destinations — enter it in the app.',
  };
}
