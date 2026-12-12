/**
 * Rule-based pilgrimage itinerary generator.
 * Uses temples, cities and attractions from the database. All distances and times are ESTIMATES
 * (straight-line distance x road factor) — never presented as live travel data.
 */
import { query } from '../db/pool.js';
import { haversineKm, roadKmEstimate, transportSuggestion, travelMinutesEstimate } from '../utils/geo.js';
import { badRequest } from '../utils/errors.js';

export interface PlanInput {
  destination: string;
  startLocation?: string | null;
  startDate?: string | null;
  days: number;
  travellers: number;
  budget?: string | null;
  travelGroup?: 'SOLO' | 'FRIENDS' | 'FAMILY' | null;
  withChildren?: boolean;
  withElderly?: boolean;
  wheelchair?: boolean;
  pace?: 'RELAXED' | 'BALANCED' | 'PACKED';
  includeAttractions?: boolean;
  preferredTempleIds?: number[];
}

export interface PlanItem {
  day_number: number;
  position: number;
  item_type: 'TEMPLE' | 'ATTRACTION' | 'MEAL' | 'REST' | 'TRAVEL' | 'CUSTOM';
  temple_id: number | null;
  place_name: string;
  start_time: string | null;
  duration_minutes: number | null;
  distance_km_estimate: number | null;
  transport_suggestion: string | null;
  notes: string | null;
}

export interface Plan {
  title: string;
  destination: string;
  resolvedArea: string;
  items: PlanItem[];
  warnings: string[];
  estimateNotice: string;
}

interface TempleRow {
  id: number; slug: string; name: string; latitude: number; longitude: number; typical_visit_minutes: number;
  elderly_friendly: boolean; family_friendly: boolean; wheelchair_access: string; city_id: number; city_name: string;
  state_name: string; food_notes: string | null; best_time_to_visit: string | null; view_count: number; dress: string | null;
}

const fmt = (mins: number) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export async function resolveArea(destination: string): Promise<{ kind: 'city' | 'state' | 'temple' | 'search'; label: string; lat: number; lng: number; ids: number[] }> {
  const d = destination.trim().toLowerCase();
  const city = (await query(
    `SELECT c.id, c.name, c.latitude, c.longitude, s.name AS state FROM cities c JOIN states s ON s.id = c.state_id
      WHERE lower(c.slug) = $1 OR lower(c.name) = $1 OR lower(c.name) LIKE $2 OR $1 LIKE '%' || lower(c.name) || '%' LIMIT 1`,
    [d, `${d}%`],
  ))[0];
  if (city) {
    const ids = (await query<{ id: number }>('SELECT id FROM temples WHERE city_id = $1 AND is_published', [city.id])).map((r) => r.id);
    return { kind: 'city', label: `${city.name}, ${city.state}`, lat: city.latitude, lng: city.longitude, ids };
  }
  const state = (await query(
    `SELECT s.id, s.name FROM states s WHERE lower(s.slug) = $1 OR lower(s.name) = $1 OR lower(s.code) = $1 OR $1 LIKE '%' || lower(s.name) || '%' LIMIT 1`,
    [d],
  ))[0];
  if (state) {
    const rows = await query<{ id: number; latitude: number; longitude: number }>(
      'SELECT t.id, t.latitude, t.longitude FROM temples t JOIN cities c ON c.id = t.city_id WHERE c.state_id = $1 AND t.is_published',
      [state.id],
    );
    const lat = rows.reduce((a, r) => a + r.latitude, 0) / Math.max(rows.length, 1);
    const lng = rows.reduce((a, r) => a + r.longitude, 0) / Math.max(rows.length, 1);
    return { kind: 'state', label: state.name, lat, lng, ids: rows.map((r) => r.id) };
  }
  const temples = await query<{ id: number; name: string; latitude: number; longitude: number }>(
    `SELECT id, name, latitude, longitude FROM temples WHERE is_published AND (lower(name) LIKE $1 OR lower(coalesce(alt_names,'')) LIKE $1 OR $2 = ANY(deity_tags)) LIMIT 10`,
    [`%${d}%`, d],
  );
  if (temples.length) {
    return { kind: temples.length === 1 ? 'temple' : 'search', label: temples.length === 1 ? temples[0].name : destination, lat: temples[0].latitude, lng: temples[0].longitude, ids: temples.map((t) => t.id) };
  }
  throw badRequest(`We could not find "${destination}" in YatraSetu. Try a city (e.g. Varanasi), a state (e.g. Tamil Nadu) or a temple name.`);
}

export async function generatePlan(input: PlanInput): Promise<Plan> {
  const area = await resolveArea(input.destination);
  const warnings: string[] = [];
  const pref = new Set(input.preferredTempleIds ?? []);
  const fragile = !!(input.withElderly || input.withChildren || input.wheelchair);

  // Candidate pool: temples in the area, preferred temples, and (for single-city trips) temples within 150 km.
  let candidates = await query<TempleRow>(
    `SELECT t.id, t.slug, t.name, t.latitude, t.longitude, t.typical_visit_minutes, t.elderly_friendly, t.family_friendly,
            t.wheelchair_access, t.city_id, c.name AS city_name, s.name AS state_name, c.food_notes, t.best_time_to_visit, t.view_count,
            (SELECT r.description FROM temple_rules r WHERE r.temple_id = t.id AND r.category = 'DRESS_CODE' ORDER BY r.sort_order LIMIT 1) AS dress
       FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id
      WHERE t.is_published AND (t.id = ANY($1::int[]) OR t.id = ANY($2::int[]))`,
    [area.ids, [...pref]],
  );
  const neededStops = input.days * (fragile || input.pace === 'RELAXED' ? 2 : input.pace === 'PACKED' ? 4 : 3);
  if (candidates.length < neededStops) {
    const extra = await query<TempleRow>(
      `SELECT t.id, t.slug, t.name, t.latitude, t.longitude, t.typical_visit_minutes, t.elderly_friendly, t.family_friendly,
              t.wheelchair_access, t.city_id, c.name AS city_name, s.name AS state_name, c.food_notes, t.best_time_to_visit, t.view_count,
              (SELECT r.description FROM temple_rules r WHERE r.temple_id = t.id AND r.category = 'DRESS_CODE' ORDER BY r.sort_order LIMIT 1) AS dress
         FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id
        WHERE t.is_published AND NOT (t.id = ANY($1::int[]))`,
      [candidates.map((c) => c.id)],
    );
    const withKm = extra.map((t) => ({ t, km: haversineKm(area.lat, area.lng, t.latitude, t.longitude) })).sort((a, b) => a.km - b.km);
    const near = withKm.filter((x) => x.km <= 150).map((x) => x.t);
    candidates = candidates.concat(near.slice(0, neededStops - candidates.length));
    // Multi-day trips with very few local temples: offer a longer day-trip (clearly flagged).
    if (candidates.length < input.days) {
      const far = withKm.filter((x) => x.km > 150 && x.km <= 260 && !candidates.some((c) => c.id === x.t.id));
      if (far.length) {
        candidates = candidates.concat(far.slice(0, input.days - candidates.length).map((x) => x.t));
        warnings.push(`Includes a long day-trip (${far.slice(0, input.days - 1).map((x) => `${x.t.name}, ~${Math.round(x.km * 1.3)} km by road, estimate`).join('; ')}). Consider an overnight stay.`);
      }
    }
  }

  // Accessibility filtering — only exclude when the data says NO; flag UNKNOWN honestly.
  if (input.wheelchair) {
    const before = candidates.length;
    candidates = candidates.filter((t) => t.wheelchair_access !== 'NO' || pref.has(t.id));
    if (candidates.length < before) warnings.push('Some temples were left out because their recorded wheelchair access is "No".');
    if (candidates.some((t) => t.wheelchair_access === 'UNKNOWN')) warnings.push('Wheelchair access is unconfirmed for some stops — check with the temple before travelling.');
  }
  if (input.withElderly) {
    const before = candidates.length;
    candidates = candidates.filter((t) => t.elderly_friendly || t.wheelchair_access !== 'NO' || pref.has(t.id));
    if (candidates.length < before) warnings.push('Strenuous hill shrines were removed for elderly travellers.');
  }

  if (!candidates.length) throw badRequest('No suitable temples were found for these preferences in the selected destination.');

  // Order: preferred first, then popularity; then nearest-neighbour route from area centre.
  candidates.sort((a, b) => Number(pref.has(b.id)) - Number(pref.has(a.id)) || b.view_count - a.view_count);
  const chosen = candidates.slice(0, neededStops);
  const ordered: TempleRow[] = [];
  let cur = { lat: area.lat, lng: area.lng };
  const pool = [...chosen];
  while (pool.length) {
    pool.sort((a, b) => haversineKm(cur.lat, cur.lng, a.latitude, a.longitude) - haversineKm(cur.lat, cur.lng, b.latitude, b.longitude));
    const next = pool.shift()!;
    ordered.push(next);
    cur = { lat: next.latitude, lng: next.longitude };
  }

  const attractions = input.includeAttractions === false ? [] : await query<{ name: string; latitude: number; longitude: number; description: string | null; city_id: number }>(
    `SELECT name, latitude, longitude, description, city_id FROM places WHERE category = 'ATTRACTION' AND city_id = ANY($1::int[])`,
    [[...new Set(ordered.map((t) => t.city_id))]],
  );

  const perDay = Math.max(1, Math.ceil(ordered.length / input.days));
  const items: PlanItem[] = [];
  const dayStart = input.withElderly || input.withChildren ? 8 * 60 : 6 * 60 + 30;
  const DAY_BUDGET_MIN = fragile ? 7 * 60 : 10 * 60;
  let idx = 0;
  let prev: { lat: number; lng: number } | null = null;

  for (let day = 1; day <= input.days; day++) {
    let clock = dayStart;
    let pos = 0;
    let used = 0;
    let stopsToday = 0;
    let lunchDone = false;
    const push = (it: Omit<PlanItem, 'day_number' | 'position'>) => items.push({ ...it, day_number: day, position: pos++ });

    while (idx < ordered.length && stopsToday < perDay) {
      const t = ordered[idx];
      const straight = prev ? haversineKm(prev.lat, prev.lng, t.latitude, t.longitude) : 0;
      const road = roadKmEstimate(straight);
      const travelMin = prev ? travelMinutesEstimate(road) : 0;
      if (stopsToday > 0 && used + travelMin + t.typical_visit_minutes > DAY_BUDGET_MIN) break;
      if (prev && road >= 0.5) {
        push({ item_type: 'TRAVEL', temple_id: null, place_name: `Travel to ${t.name}`, start_time: fmt(clock), duration_minutes: travelMin, distance_km_estimate: road, transport_suggestion: transportSuggestion(road), notes: 'Estimated distance and time (not live traffic).' });
        clock += travelMin;
        used += travelMin;
      }
      // Take lunch first if the visit would otherwise run well past lunchtime.
      if (!lunchDone && clock >= 11 * 60 && clock + t.typical_visit_minutes > 14 * 60) {
        push({ item_type: 'MEAL', temple_id: null, place_name: `Lunch in ${t.city_name}`, start_time: fmt(clock), duration_minutes: 60, distance_km_estimate: null, transport_suggestion: null, notes: t.food_notes ?? 'Try a local vegetarian thali.' });
        clock += 60;
        lunchDone = true;
      }
      const notes = [
        t.dress ? `Dress: ${t.dress}` : null,
        input.wheelchair && t.wheelchair_access !== 'YES' ? `Wheelchair access: ${t.wheelchair_access.toLowerCase()} (unconfirmed).` : null,
        'Timings are not verified — check before visiting.',
      ].filter(Boolean).join(' ');
      push({ item_type: 'TEMPLE', temple_id: t.id, place_name: t.name, start_time: fmt(clock), duration_minutes: t.typical_visit_minutes, distance_km_estimate: null, transport_suggestion: null, notes });
      clock += t.typical_visit_minutes;
      used += t.typical_visit_minutes;
      prev = { lat: t.latitude, lng: t.longitude };
      idx++;
      stopsToday++;

      if (!lunchDone && clock >= 11 * 60 + 30) {
        push({ item_type: 'MEAL', temple_id: null, place_name: `Lunch in ${t.city_name}`, start_time: fmt(clock), duration_minutes: 60, distance_km_estimate: null, transport_suggestion: null, notes: t.food_notes ?? 'Try a local vegetarian thali.' });
        clock += 60;
        lunchDone = true;
        const rest = fragile ? 90 : 30;
        push({ item_type: 'REST', temple_id: null, place_name: 'Rest break', start_time: fmt(clock), duration_minutes: rest, distance_km_estimate: null, transport_suggestion: null, notes: fragile ? 'Longer rest for elderly travellers / children; many temples close in the early afternoon anyway.' : 'Many temples close for a few hours in the afternoon.' });
        clock += rest;
      }
    }
    if (!lunchDone) {
      const city = ordered[Math.max(0, idx - 1)];
      push({ item_type: 'MEAL', temple_id: null, place_name: `Meal in ${city?.city_name ?? area.label}`, start_time: fmt(Math.max(clock, 12 * 60 + 30)), duration_minutes: 60, distance_km_estimate: null, transport_suggestion: null, notes: city?.food_notes ?? null });
      clock = Math.max(clock, 12 * 60 + 30) + 60;
    }
    const lastCityId = ordered[Math.max(0, idx - 1)]?.city_id;
    const attr = attractions.filter((a) => a.city_id === lastCityId)[day - 1] ?? (stopsToday === 0 ? attractions[day - 1] : undefined);
    if (attr) {
      const road = prev ? roadKmEstimate(haversineKm(prev.lat, prev.lng, attr.latitude, attr.longitude)) : null;
      push({ item_type: 'ATTRACTION', temple_id: null, place_name: attr.name, start_time: fmt(Math.max(clock, 16 * 60)), duration_minutes: 90, distance_km_estimate: road, transport_suggestion: road != null ? transportSuggestion(road) : null, notes: attr.description });
    }
    if (stopsToday === 0 && !attr) {
      push({ item_type: 'CUSTOM', temple_id: null, place_name: 'Free time / local exploration', start_time: fmt(dayStart), duration_minutes: null, distance_km_estimate: null, transport_suggestion: null, notes: 'Add your own stops, or use this day for rest and travel.' });
    }
  }
  if (idx < ordered.length) warnings.push(`${ordered.length - idx} more temple(s) did not fit — consider adding a day.`);

  return {
    title: `${input.days}-day yatra: ${area.label}`,
    destination: input.destination,
    resolvedArea: area.label,
    items,
    warnings,
    estimateNotice: 'Distances are straight-line × 1.3 road-factor estimates and times assume typical conditions. They are not live travel data. Temple timings are pending verification — always confirm before visiting.',
  };
}
