import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, query } from '../db/pool.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { notFound } from '../utils/errors.js';
import { answerQuestion } from '../services/assistant.js';
import { logActivity } from '../services/core.js';

export const aiRouter = Router();

const aiLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many questions — please wait a minute.' } } });

/**
 * Ask Yatra AI. Logged-in users get conversation history persisted; guests get a stateless answer.
 */
aiRouter.post(
  '/chat',
  aiLimiter,
  optionalAuth,
  validate({
    body: z.object({
      message: z.string().trim().min(1).max(1500),
      conversationId: z.string().uuid().optional().nullable(),
      templeId: z.number().int().positive().optional().nullable(),
    }),
  }),
  async (req, res) => {
    const { message, templeId } = req.valid.body;
    let conversationId: string | null = req.valid.body.conversationId ?? null;
    let history: { role: 'user' | 'assistant'; content: string }[] = [];
    let prefs = null;

    if (req.user) {
      prefs = await one('SELECT travel_types, accessibility_needs, dietary FROM user_preferences WHERE user_id = $1', [req.user.id]);
      if (conversationId) {
        const conv = await one('SELECT id FROM ai_conversations WHERE id = $1 AND user_id = $2', [conversationId, req.user.id]);
        if (!conv) throw notFound('Conversation not found');
        history = await query(`SELECT role, content FROM ai_messages WHERE conversation_id = $1 ORDER BY id`, [conversationId]);
      } else {
        conversationId = (await one(
          'INSERT INTO ai_conversations (user_id, title, context_temple_id) VALUES ($1,$2,$3) RETURNING id',
          [req.user.id, message.slice(0, 80), templeId ?? null],
        ))!.id;
      }
    }

    const reply = await answerQuestion(message, history, templeId ?? null, prefs);

    if (req.user && conversationId) {
      await query(`INSERT INTO ai_messages (conversation_id, role, content) VALUES ($1,'user',$2)`, [conversationId, message]);
      await query(`INSERT INTO ai_messages (conversation_id, role, content, provider, metadata) VALUES ($1,'assistant',$2,$3,$4)`, [
        conversationId, reply.content, reply.provider, JSON.stringify({ actions: reply.actions, isDemo: reply.isDemo }),
      ]);
      await query('UPDATE ai_conversations SET updated_at = now() WHERE id = $1', [conversationId]);
    }
    logActivity(req.user?.id, 'AI_QUESTION', null, null, { provider: reply.provider });
    res.json({ conversationId, reply });
  },
);

aiRouter.get('/conversations', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT c.id, c.title, c.created_at, c.updated_at, (SELECT count(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count
       FROM ai_conversations c WHERE c.user_id = $1 ORDER BY c.updated_at DESC LIMIT 50`,
    [req.user!.id],
  );
  res.json({ conversations: rows });
});

aiRouter.get('/conversations/:id', requireAuth, validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res) => {
  const conv = await one('SELECT * FROM ai_conversations WHERE id = $1 AND user_id = $2', [req.valid.params.id, req.user!.id]);
  if (!conv) throw notFound('Conversation not found');
  const messages = await query('SELECT id, role, content, provider, metadata, created_at FROM ai_messages WHERE conversation_id = $1 ORDER BY id', [conv.id]);
  res.json({ conversation: conv, messages });
});

aiRouter.delete('/conversations/:id', requireAuth, validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res) => {
  await query('DELETE FROM ai_conversations WHERE id = $1 AND user_id = $2', [req.valid.params.id, req.user!.id]);
  res.json({ ok: true });
});
