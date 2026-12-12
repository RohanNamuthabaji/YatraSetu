import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../db/pool.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/common.js';
import { notFound } from '../utils/errors.js';
import { logActivity, notify } from '../services/core.js';

export const festivalsRouter = Router();

const FESTIVAL_SELECT = `f.id, f.slug, f.name, f.start_date, f.end_date, f.date_status, f.description, f.special_timings, f.image_url,
  f.is_demo, f.source, f.source_url, f.verification_status, t.id AS temple_id, t.name AS temple_name, t.slug AS temple_slug, t.art_style,
  c.name AS city_name, s.name AS state_name, s.slug AS state_slug`;
const FESTIVAL_FROM = `FROM festivals f LEFT JOIN temples t ON t.id = f.temple_id LEFT JOIN cities c ON c.id = f.city_id LEFT JOIN states s ON s.id = f.state_id`;

festivalsRouter.get(
  '/',
  optionalAuth,
  validate({
    query: z.object({
      state: z.string().max(80).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      templeId: z.coerce.number().int().optional(),
      includePast: z.enum(['true', 'false']).optional(),
      q: z.string().max(80).optional(),
    }),
  }),
  async (req, res) => {
    const f = req.valid.query;
    const rows = await query(
      `SELECT ${FESTIVAL_SELECT}
              ${req.user ? `, EXISTS (SELECT 1 FROM festival_reminders r WHERE r.festival_id = f.id AND r.user_id = $6) AS saved,
                 (SELECT remind_days_before FROM festival_reminders r WHERE r.festival_id = f.id AND r.user_id = $6) AS remind_days_before` : ''}
         ${FESTIVAL_FROM}
        WHERE ($1::text IS NULL OR s.slug = $1)
          AND ($2::text IS NULL OR to_char(f.start_date, 'YYYY-MM') = $2 OR to_char(coalesce(f.end_date, f.start_date), 'YYYY-MM') = $2)
          AND ($3::int IS NULL OR f.temple_id = $3)
          AND ($4::boolean OR coalesce(f.end_date, f.start_date) >= CURRENT_DATE)
          AND ($5::text IS NULL OR lower(f.name) LIKE '%' || lower($5) || '%' OR lower(t.name) LIKE '%' || lower($5) || '%')
        ORDER BY f.start_date`,
      [f.state ?? null, f.month ?? null, f.templeId ?? null, f.includePast === 'true', f.q ?? null, ...(req.user ? [req.user.id] : [])],
    );
    res.json({ festivals: rows });
  },
);

festivalsRouter.get('/:slug', async (req, res) => {
  const row = await one(`SELECT ${FESTIVAL_SELECT} ${FESTIVAL_FROM} WHERE f.slug = $1`, [req.params.slug]);
  if (!row) throw notFound('Festival not found');
  res.json({ festival: row });
});

/** Downloadable .ics so users can add the festival to any calendar app. */
festivalsRouter.get('/:id/ics', validate({ params: idParam }), async (req, res) => {
  const f = await one(`SELECT ${FESTIVAL_SELECT} ${FESTIVAL_FROM} WHERE f.id = $1`, [req.valid.params.id]);
  if (!f) throw notFound('Festival not found');
  const d = (s: string) => s.replace(/-/g, '');
  const end = new Date(`${f.end_date ?? f.start_date}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const esc = (s: string) => s.replace(/[,;\\]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const dateNote = f.date_status === 'CONFIRMED' ? '' : ' (DATE NOT YET CONFIRMED — verify with the temple)';
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YatraSetu//Festival Calendar//EN', 'BEGIN:VEVENT',
    `UID:festival-${f.id}@yatrasetu`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d(f.start_date)}`, `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replace(/-/g, '')}`,
    `SUMMARY:${esc(f.name + (f.temple_name ? ` — ${f.temple_name}` : ''))}`,
    `DESCRIPTION:${esc(f.description + dateNote)}`,
    `LOCATION:${esc([f.temple_name, f.city_name, f.state_name].filter(Boolean).join(', '))}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${f.slug}.ics"`);
  res.send(ics);
});

festivalsRouter.put(
  '/:id/reminder',
  requireAuth,
  validate({ params: idParam, body: z.object({ remindDaysBefore: z.number().int().min(0).max(60).nullable().optional() }) }),
  async (req, res) => {
    const fest = await one('SELECT id, name, start_date FROM festivals WHERE id = $1', [req.valid.params.id]);
    if (!fest) throw notFound('Festival not found');
    const days = req.valid.body.remindDaysBefore ?? null;
    await query(
      `INSERT INTO festival_reminders (user_id, festival_id, remind_days_before) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, festival_id) DO UPDATE SET remind_days_before = EXCLUDED.remind_days_before, notified_at = NULL`,
      [req.user!.id, fest.id, days],
    );
    await logActivity(req.user!.id, 'FESTIVAL_SAVED', 'festival', fest.id);
    if (days !== null) await notify(req.user!.id, 'Festival reminder set', `We will remind you ${days} day(s) before ${fest.name} (${fest.start_date}).`, '/festivals');
    res.json({ saved: true, remindDaysBefore: days });
  },
);

festivalsRouter.delete('/:id/reminder', requireAuth, validate({ params: idParam }), async (req, res) => {
  await query('DELETE FROM festival_reminders WHERE user_id = $1 AND festival_id = $2', [req.user!.id, req.valid.params.id]);
  res.json({ saved: false });
});

/** Creates in-app notifications for reminders that are due. Runs periodically from server.ts. */
export async function dispatchDueFestivalReminders(): Promise<number> {
  const due = await query(
    `SELECT r.id, r.user_id, f.name, f.start_date, f.date_status FROM festival_reminders r JOIN festivals f ON f.id = r.festival_id
      WHERE r.remind_days_before IS NOT NULL AND r.notified_at IS NULL AND f.start_date - r.remind_days_before <= CURRENT_DATE AND f.start_date >= CURRENT_DATE`,
  );
  for (const r of due) {
    await notify(r.user_id, `${r.name} is coming up`, `${r.name} starts on ${r.start_date}${r.date_status === 'CONFIRMED' ? '' : ' (date not yet officially confirmed)'}.`, '/festivals');
    await query('UPDATE festival_reminders SET notified_at = now() WHERE id = $1', [r.id]);
  }
  return due.length;
}
