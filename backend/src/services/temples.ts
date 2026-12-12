import { hasPostgis, one, query } from '../db/pool.js';
import { haversineSql } from '../utils/geo.js';

export const TEMPLE_CARD_SELECT = `
  t.id, t.slug, t.name, t.alt_names, t.main_deity, t.deity_tags, t.short_description, t.latitude, t.longitude,
  t.family_friendly, t.elderly_friendly, t.wheelchair_access, t.art_style, t.verification_status, t.is_demo,
  t.typical_visit_minutes, t.view_count,
  c.id AS city_id, c.name AS city_name, c.slug AS city_slug, s.id AS state_id, s.name AS state_name, s.slug AS state_slug,
  (SELECT url FROM temple_images i WHERE i.temple_id = t.id AND i.status = 'APPROVED' ORDER BY i.is_primary DESC, i.id LIMIT 1) AS image_url,
  (SELECT credit FROM temple_images i WHERE i.temple_id = t.id AND i.status = 'APPROVED' ORDER BY i.is_primary DESC, i.id LIMIT 1) AS image_credit,
  (SELECT license FROM temple_images i WHERE i.temple_id = t.id AND i.status = 'APPROVED' ORDER BY i.is_primary DESC, i.id LIMIT 1) AS image_license,
  (SELECT round(avg(rating)::numeric, 1) FROM reviews rv WHERE rv.temple_id = t.id AND rv.status = 'VISIBLE') AS avg_rating,
  (SELECT count(*) FROM reviews rv WHERE rv.temple_id = t.id AND rv.status = 'VISIBLE') AS review_count`;

export const TEMPLE_FROM = `FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id`;

export async function nearbyTemples(lat: number, lng: number, radiusKm: number, excludeId?: number, limit = 8) {
  if (await hasPostgis()) {
    return query(
      `SELECT ${TEMPLE_CARD_SELECT}, round((ST_Distance(t.geom, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography) / 1000)::numeric, 1) AS distance_km
         ${TEMPLE_FROM}
        WHERE t.is_published AND ST_DWithin(t.geom, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, $3 * 1000)
          AND ($4::int IS NULL OR t.id <> $4)
        ORDER BY distance_km LIMIT $5`,
      [lat, lng, radiusKm, excludeId ?? null, limit],
    );
  }
  return query(
    `SELECT * FROM (
       SELECT ${TEMPLE_CARD_SELECT}, round(${haversineSql('$1', '$2')}::numeric, 1) AS distance_km
         ${TEMPLE_FROM} WHERE t.is_published AND ($4::int IS NULL OR t.id <> $4)) x
      WHERE distance_km <= $3 ORDER BY distance_km LIMIT $5`,
    [lat, lng, radiusKm, excludeId ?? null, limit],
  );
}

export async function getTempleFull(idOrSlug: string | number) {
  const byId = typeof idOrSlug === 'number' || /^\d+$/.test(String(idOrSlug));
  const temple = await one(
    `SELECT t.*, c.name AS city_name, c.slug AS city_slug, c.food_notes, c.transport_notes, s.name AS state_name, s.slug AS state_slug,
            vb.full_name AS verified_by_name
       ${TEMPLE_FROM} LEFT JOIN users vb ON vb.id = t.verified_by
      WHERE ${byId ? 't.id = $1' : 't.slug = $1'}`,
    [byId ? Number(idOrSlug) : String(idOrSlug)],
  );
  if (!temple) return null;
  delete temple.search_vector;
  delete temple.geom;
  const [timings, rules, facilities, images, festivals, announcements, places, ratings] = await Promise.all([
    query(`SELECT tt.*, u.full_name AS verified_by_name FROM temple_timings tt LEFT JOIN users u ON u.id = tt.verified_by WHERE temple_id = $1 ORDER BY sort_order, id`, [temple.id]),
    query(`SELECT tr.*, u.full_name AS verified_by_name FROM temple_rules tr LEFT JOIN users u ON u.id = tr.verified_by WHERE temple_id = $1 ORDER BY sort_order, id`, [temple.id]),
    query(`SELECT * FROM temple_facilities WHERE temple_id = $1 ORDER BY facility`, [temple.id]),
    query(`SELECT id, url, caption, credit, license, is_primary FROM temple_images WHERE temple_id = $1 AND status = 'APPROVED' ORDER BY is_primary DESC, id`, [temple.id]),
    query(`SELECT id, slug, name, start_date, end_date, date_status, description, special_timings, verification_status FROM festivals WHERE temple_id = $1 AND coalesce(end_date, start_date) >= CURRENT_DATE ORDER BY start_date LIMIT 5`, [temple.id]),
    query(`SELECT id, title, body, priority, starts_at FROM announcements WHERE temple_id = $1 AND is_published AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now()) ORDER BY starts_at DESC LIMIT 5`, [temple.id]),
    query(`SELECT id, name, category, description, latitude, longitude, round(${haversineSql('$2', '$3', 'p')}::numeric, 1) AS distance_km, is_demo, source
             FROM places p WHERE (p.city_id = $1 OR p.temple_id = $4) ORDER BY distance_km LIMIT 12`, [temple.city_id, temple.latitude, temple.longitude, temple.id]),
    one(`SELECT round(avg(rating)::numeric,1) AS avg_rating, count(*) AS review_count FROM reviews WHERE temple_id = $1 AND status = 'VISIBLE'`, [temple.id]),
  ]);
  const nearby = await nearbyTemples(temple.latitude, temple.longitude, 200, temple.id, 6);
  return { ...temple, ...ratings, timings, rules, facilities, images, festivals, announcements, places, nearby };
}
