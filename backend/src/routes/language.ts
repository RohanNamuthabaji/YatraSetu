import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, query } from '../db/pool.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { assertImageBuffer, idParam, imageUpload, validate } from '../middleware/common.js';
import { badRequest } from '../utils/errors.js';
import { explainSignLocally, runOcr, synthesizeSpeech, translate } from '../providers/integrations.js';
import { getAIProvider } from '../providers/ai.js';
import { logActivity } from '../services/core.js';
import { guessLanguageFromScript } from '../utils/transliterate.js';

export const languageRouter = Router();

const heavyLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

languageRouter.get('/languages', async (_req, res) => {
  const rows = await query(
    `SELECT l.*, EXISTS (SELECT 1 FROM phrase_translations t WHERE t.language_code = l.code) AS has_phrasebook FROM languages l ORDER BY sort_order`,
  );
  res.json({ languages: rows });
});

languageRouter.get(
  '/phrases',
  validate({ query: z.object({ lang: z.string().max(5).default('hi'), audience: z.string().max(30).optional(), category: z.string().max(30).optional() }) }),
  async (req, res) => {
    const { lang, audience, category } = req.valid.query;
    const rows = await query(
      `SELECT p.id, p.category, p.audiences, p.english, t.text, t.phonetic, t.review_status, t.language_code
         FROM phrases p LEFT JOIN phrase_translations t ON t.phrase_id = p.id AND t.language_code = $1
        WHERE ($2::text IS NULL OR $2 = ANY(p.audiences)) AND ($3::text IS NULL OR p.category = $3)
        ORDER BY p.sort_order`,
      [lang, audience ?? null, category ?? null],
    );
    const language = await one('SELECT * FROM languages WHERE code = $1', [lang]);
    res.json({ language, phrases: rows });
  },
);

languageRouter.post(
  '/translate',
  heavyLimiter,
  optionalAuth,
  validate({ body: z.object({ text: z.string().trim().min(1).max(2000), source: z.string().max(5).optional().nullable(), target: z.string().min(2).max(5) }) }),
  async (req, res) => {
    const { text, source, target } = req.valid.body;
    const result = await translate(text, source ?? 'auto', target);
    logActivity(req.user?.id, 'TRANSLATE', null, null, { target, provider: result.provider });
    res.json(result);
  },
);

languageRouter.post('/detect', validate({ body: z.object({ text: z.string().min(1).max(2000) }) }), async (req, res) => {
  res.json({ language: guessLanguageFromScript(req.valid.body.text), method: 'script-based detection' });
});

languageRouter.post(
  '/tts',
  heavyLimiter,
  validate({ body: z.object({ text: z.string().trim().min(1).max(500), locale: z.string().max(10) }) }),
  async (req, res) => {
    const audio = await synthesizeSpeech(req.valid.body.text, req.valid.body.locale);
    if (!audio) {
      res.json({ provider: 'browser', message: 'Use the browser speech engine (no server TTS configured).' });
      return;
    }
    res.json({ provider: 'google', ...audio });
  },
);

/** Scan & Understand: OCR -> language detection -> translation -> plain-English explanation. */
languageRouter.post('/scan', heavyLimiter, optionalAuth, imageUpload.single('image'), async (req, res) => {
  if (!req.file) throw badRequest('Please attach an image (JPEG, PNG or WebP)');
  assertImageBuffer(req.file.buffer);
  const langHint = typeof req.body?.langHint === 'string' ? req.body.langHint.slice(0, 5) : undefined;
  const target = typeof req.body?.target === 'string' ? req.body.target.slice(0, 5) : 'en';
  const ocr = await runOcr(req.file.buffer, langHint);
  if (!ocr.text) {
    res.json({ ocr, translation: null, explanation: 'No readable text was found. Try a closer, well-lit photo.' });
    return;
  }
  const translation = await translate(ocr.text, ocr.language ?? 'auto', target);
  let explanation: string;
  let explanationProvider = 'keywords';
  const ai = getAIProvider();
  if (ai) {
    try {
      explanation = await ai.complete(
        'You help tourists in India understand signs, notices, tickets and menus. Explain the text in simple English in 2-4 sentences. If it is a menu, explain dishes briefly. Do not guess beyond the text; do not give allergen guarantees.',
        [{ role: 'user', content: `Text (${ocr.language ?? 'unknown language'}):\n${ocr.text}\n\nMachine translation: ${translation.translatedText ?? 'not available'}` }],
        350,
      );
      explanationProvider = ai.name;
    } catch {
      explanation = explainSignLocally(ocr.text, translation.translatedText);
    }
  } else {
    explanation = explainSignLocally(ocr.text, translation.translatedText);
  }
  logActivity(req.user?.id, 'SCAN', null, null, { provider: ocr.provider });
  res.json({ ocr, translation, explanation, explanationProvider });
});

// ------------------------------------------------------------------ Saved phrases
languageRouter.get('/saved-phrases', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT s.*, l.name AS language_name, l.tts_locale FROM saved_phrases s JOIN languages l ON l.code = s.language_code WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
    [req.user!.id],
  );
  res.json({ phrases: rows });
});

languageRouter.post(
  '/saved-phrases',
  requireAuth,
  validate({
    body: z.object({
      phraseId: z.number().int().positive().optional().nullable(),
      languageCode: z.string().min(2).max(5),
      english: z.string().trim().min(1).max(500),
      translated: z.string().trim().min(1).max(1000),
      phonetic: z.string().max(1000).optional().nullable(),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const row = await one(
      `INSERT INTO saved_phrases (user_id, phrase_id, language_code, english, translated, phonetic) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id, language_code, english) DO UPDATE SET translated = EXCLUDED.translated, phonetic = EXCLUDED.phonetic RETURNING *`,
      [req.user!.id, b.phraseId ?? null, b.languageCode, b.english, b.translated, b.phonetic ?? null],
    );
    await logActivity(req.user!.id, 'PHRASE_SAVED', 'phrase', row.id);
    res.status(201).json({ phrase: row });
  },
);

languageRouter.delete('/saved-phrases/:id', requireAuth, validate({ params: idParam }), async (req, res) => {
  await query('DELETE FROM saved_phrases WHERE id = $1 AND user_id = $2', [req.valid.params.id, req.user!.id]);
  res.json({ ok: true });
});
