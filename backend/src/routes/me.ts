import { Router } from 'express';
import { one, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/common.js';
import { TEMPLE_CARD_SELECT, TEMPLE_FROM } from '../services/temples.js';

export const meRouter = Router();
meRouter.use(requireAuth);

/** Everything the My Yatra dashboard needs in one request. */
meRouter.get('/dashboard', async (req, res) => {
  const uid = req.user!.id;
  const [saved, visited, itineraries, reminders, cases, phrases, conversations, activity, stats] = await Promise.all([
    query(`SELECT ${TEMPLE_CARD_SELECT}, st.created_at AS saved_at ${TEMPLE_FROM} JOIN saved_temples st ON st.temple_id = t.id WHERE st.user_id = $1 ORDER BY st.created_at DESC`, [uid]),
    query(`SELECT ${TEMPLE_CARD_SELECT}, v.visited_on, v.notes AS visit_notes ${TEMPLE_FROM} JOIN visited_temples v ON v.temple_id = t.id WHERE v.user_id = $1 ORDER BY v.visited_on DESC`, [uid]),
    query(`SELECT i.id, i.title, i.destination, i.start_date, i.days, i.travellers, i.share_token IS NOT NULL AS shared, i.updated_at,
                  (SELECT count(*) FROM itinerary_items x WHERE x.itinerary_id = i.id AND x.item_type = 'TEMPLE') AS temple_count
             FROM itineraries i WHERE i.user_id = $1 ORDER BY i.start_date NULLS LAST, i.created_at DESC`, [uid]),
    query(`SELECT f.id, f.slug, f.name, f.start_date, f.end_date, f.date_status, r.remind_days_before, t.name AS temple_name
             FROM festival_reminders r JOIN festivals f ON f.id = r.festival_id LEFT JOIN temples t ON t.id = f.temple_id
            WHERE r.user_id = $1 ORDER BY f.start_date`, [uid]),
    query(`SELECT lf.id, lf.case_code, lf.case_type, lf.item_name, lf.status, lf.updated_at FROM lost_found_cases lf WHERE lf.user_id = $1 ORDER BY lf.updated_at DESC`, [uid]),
    query(`SELECT s.*, l.name AS language_name, l.tts_locale FROM saved_phrases s JOIN languages l ON l.code = s.language_code WHERE s.user_id = $1 ORDER BY s.created_at DESC`, [uid]),
    query(`SELECT c.id, c.title, c.updated_at, (SELECT count(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count FROM ai_conversations c WHERE c.user_id = $1 ORDER BY c.updated_at DESC LIMIT 10`, [uid]),
    query(`SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at,
                  CASE WHEN a.entity_type = 'temple' THEN (SELECT name FROM temples WHERE id::text = a.entity_id) END AS entity_name
             FROM activity_log a WHERE a.user_id = $1 AND a.action NOT IN ('LOGIN','LOGOUT') ORDER BY a.created_at DESC LIMIT 15`, [uid]),
    one(`SELECT (SELECT count(*) FROM saved_temples WHERE user_id = $1) AS saved, (SELECT count(*) FROM visited_temples WHERE user_id = $1) AS visited,
                (SELECT count(*) FROM itineraries WHERE user_id = $1) AS plans, (SELECT count(DISTINCT c.state_id) FROM visited_temples v JOIN temples t ON t.id = v.temple_id JOIN cities c ON c.id = t.city_id WHERE v.user_id = $1) AS states_visited`, [uid]),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  res.json({
    stats,
    savedTemples: saved,
    visitedTemples: visited,
    itineraries,
    upcoming: itineraries.filter((i: any) => i.start_date && i.start_date >= today),
    festivalReminders: reminders,
    lostFoundCases: cases,
    savedPhrases: phrases,
    conversations,
    recentActivity: activity,
  });
});

meRouter.get('/notifications', async (req, res) => {
  const rows = await query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [req.user!.id]);
  const unread = rows.filter((r: any) => !r.is_read).length;
  res.json({ notifications: rows, unread });
});

meRouter.post('/notifications/read-all', async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE user_id = $1', [req.user!.id]);
  res.json({ ok: true });
});

meRouter.post('/notifications/:id/read', validate({ params: idParam }), async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2', [req.valid.params.id, req.user!.id]);
  res.json({ ok: true });
});

