import type pg from 'pg';
import { one, pool, query, type Queryable } from '../db/pool.js';
import { sendEmail } from '../providers/integrations.js';

export async function logActivity(
  userId: string | null | undefined,
  action: string,
  entityType?: string | null,
  entityId?: string | number | null,
  metadata: Record<string, unknown> = {},
  db: Queryable = pool,
) {
  try {
    await db.query(
      'INSERT INTO activity_log (user_id, action, entity_type, entity_id, metadata) VALUES ($1,$2,$3,$4,$5)',
      [userId ?? null, action, entityType ?? null, entityId != null ? String(entityId) : null, JSON.stringify(metadata)],
    );
  } catch (err) {
    console.warn('[activity] failed to log', (err as Error).message);
  }
}

export async function notify(userId: string, title: string, body: string, link?: string, db: Queryable = pool) {
  await db.query('INSERT INTO notifications (user_id, title, body, link) VALUES ($1,$2,$3,$4)', [userId, title, body, link ?? null]);
  // Email copy only when the user opted in.
  const prefs = await one<{ email: string; notify_email: boolean }>(
    `SELECT u.email, coalesce(p.notify_email, false) AS notify_email FROM users u LEFT JOIN user_preferences p ON p.user_id = u.id WHERE u.id = $1`,
    [userId],
    db,
  );
  if (prefs?.notify_email) {
    sendEmail(prefs.email, `YatraSetu: ${title}`, `${body}\n\n${link ? `Open: ${link}` : ''}`).catch((e) => console.warn('[email]', e.message));
  }
}

export async function notifyRole(role: 'SUPER_ADMIN' | 'TEMPLE_ADMIN', title: string, body: string, link?: string, templeId?: number | null) {
  const rows =
    role === 'TEMPLE_ADMIN' && templeId
      ? await query<{ id: string }>('SELECT user_id AS id FROM admin_assignments WHERE temple_id = $1', [templeId])
      : await query<{ id: string }>('SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = $1 AND u.is_active', [role]);
  for (const r of rows) await notify(r.id, title, body, link);
}

export type VerificationStatus = 'VERIFIED_OFFICIAL' | 'RECENTLY_UPDATED' | 'PENDING_VERIFICATION' | 'REPORTED_OUTDATED';

export async function recordVerificationEvent(
  db: Queryable,
  e: { templeId: number | null; entityType: string; entityId?: number | null; action: string; from?: string | null; to?: string | null; actorId?: string | null; note?: string | null },
) {
  await db.query(
    `INSERT INTO verification_events (temple_id, entity_type, entity_id, action, status_from, status_to, actor_id, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [e.templeId, e.entityType, e.entityId ?? null, e.action, e.from ?? null, e.to ?? null, e.actorId ?? null, e.note ?? null],
  );
}

/** Maps a report entity type to its table. */
export const ENTITY_TABLES: Record<string, string> = {
  TEMPLE: 'temples',
  TIMING: 'temple_timings',
  RULE: 'temple_rules',
  FACILITY: 'temple_facilities',
  FESTIVAL: 'festivals',
};

const TIMING_FIELDS = ['kind', 'label', 'days', 'start_time', 'end_time', 'notes'] as const;
const RULE_FIELDS = ['category', 'title', 'description'] as const;
export const TEMPLE_INFO_FIELDS = [
  'name', 'alt_names', 'main_deity', 'address', 'short_description', 'description', 'history', 'significance', 'architecture',
  'traditions', 'transport_info', 'best_time_to_visit', 'typical_visit_minutes', 'family_friendly', 'elderly_friendly',
  'wheelchair_access', 'official_website', 'official_phone', 'official_email', 'latitude', 'longitude',
] as const;

/**
 * Applies an approved change request. The super admin chooses the resulting status
 * (VERIFIED_OFFICIAL when checked against an official source, otherwise RECENTLY_UPDATED).
 */
export async function applyChangeRequest(client: pg.PoolClient, cr: { id: number; temple_id: number; entity_type: string; payload: any; source: string | null; source_url: string | null }, reviewerId: string, status: VerificationStatus = 'VERIFIED_OFFICIAL') {
  const src = cr.source ?? 'Temple administration (submitted via YatraSetu)';
  if (cr.entity_type === 'TEMPLE_INFO') {
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const f of TEMPLE_INFO_FIELDS) {
      if (cr.payload[f] !== undefined) {
        vals.push(cr.payload[f]);
        sets.push(`${f} = $${vals.length}`);
      }
    }
    vals.push(status, reviewerId, src, cr.source_url, cr.temple_id);
    const n = vals.length;
    await client.query(
      `UPDATE temples SET ${sets.length ? sets.join(', ') + ',' : ''} verification_status = $${n - 4}, verified_by = $${n - 3}, verified_at = now(),
         info_source = $${n - 2}, source_url = coalesce($${n - 1}, source_url), updated_at = now() WHERE id = $${n}`,
      vals,
    );
  } else if (cr.entity_type === 'TIMINGS') {
    await client.query('DELETE FROM temple_timings WHERE temple_id = $1', [cr.temple_id]);
    let i = 0;
    for (const t of cr.payload.items ?? []) {
      const v = TIMING_FIELDS.map((f) => t[f] ?? null);
      await client.query(
        `INSERT INTO temple_timings (temple_id, kind, label, days, start_time, end_time, notes, sort_order, source, source_url, verification_status, verified_by, verified_at)
         VALUES ($1,$2,$3,coalesce($4,'Daily'),$5,$6,$7,$8,$9,$10,$11,$12,now())`,
        [cr.temple_id, ...v, i++, src, cr.source_url, status, reviewerId],
      );
    }
  } else if (cr.entity_type === 'RULES') {
    await client.query('DELETE FROM temple_rules WHERE temple_id = $1', [cr.temple_id]);
    let i = 0;
    for (const r of cr.payload.items ?? []) {
      await client.query(
        `INSERT INTO temple_rules (temple_id, category, title, description, sort_order, source, source_url, verification_status, verified_by, verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())`,
        [cr.temple_id, ...RULE_FIELDS.map((f) => r[f]), i++, src, cr.source_url, status, reviewerId],
      );
    }
  } else if (cr.entity_type === 'FACILITIES') {
    for (const f of cr.payload.items ?? []) {
      await client.query(
        `INSERT INTO temple_facilities (temple_id, facility, availability, details, source, source_url, verification_status, verified_by, verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
         ON CONFLICT (temple_id, facility) DO UPDATE SET availability = EXCLUDED.availability, details = EXCLUDED.details,
           source = EXCLUDED.source, source_url = EXCLUDED.source_url, verification_status = EXCLUDED.verification_status,
           verified_by = EXCLUDED.verified_by, verified_at = now(), updated_at = now()`,
        [cr.temple_id, f.facility, f.availability, f.details ?? null, src, cr.source_url, status, reviewerId],
      );
    }
  }
  await client.query('UPDATE temples SET updated_at = now() WHERE id = $1', [cr.temple_id]);
  await recordVerificationEvent(client, {
    templeId: cr.temple_id, entityType: cr.entity_type, entityId: cr.id, action: 'CHANGE_APPROVED', to: status, actorId: reviewerId,
  });
}
