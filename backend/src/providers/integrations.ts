/**
 * Integration providers for storage, email, translation, OCR and TTS.
 * Each provider is selected by environment variables (see .env.example).
 * When credentials are missing the app uses clearly-labelled demo behaviour — it never
 * pretends an external integration is live.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { HttpError } from '../utils/errors.js';
import { guessLanguageFromScript, hasIndicScript, transliterate } from '../utils/transliterate.js';

const FETCH_TIMEOUT_MS = 15000;
async function fetchJson(url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    const msg = body?.error?.message ?? body?.message ?? `HTTP ${res.status}`;
    throw new HttpError(502, `External service error: ${msg}`, 'PROVIDER_ERROR');
  }
  return body;
}

// ---------------------------------------------------------------- Storage
export async function storeImage(buf: Buffer, ext: string, folder: string): Promise<string> {
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '');
  const name = `${crypto.randomUUID()}.${ext}`;
  if (config.storage.provider === 'cloudinary') {
    const { cloudinaryCloud: cloud, cloudinaryKey: key, cloudinarySecret: secret } = config.storage;
    if (!cloud || !key || !secret) throw new HttpError(500, 'Cloudinary is selected but credentials are missing', 'CONFIG');
    const timestamp = Math.floor(Date.now() / 1000);
    const toSign = `folder=yatrasetu/${safeFolder}&timestamp=${timestamp}${secret}`;
    const signature = crypto.createHash('sha1').update(toSign).digest('hex');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buf)]), name);
    form.append('api_key', key);
    form.append('timestamp', String(timestamp));
    form.append('folder', `yatrasetu/${safeFolder}`);
    form.append('signature', signature);
    const body = await fetchJson(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: form });
    return body.secure_url as string;
  }
  const dir = path.join(config.uploadDir, safeFolder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);
  return `/uploads/${safeFolder}/${name}`;
}

// ---------------------------------------------------------------- Email
let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
export async function sendEmail(to: string, subject: string, text: string): Promise<{ delivered: boolean; provider: string }> {
  if (config.email.provider === 'smtp' && config.email.smtpHost) {
    transporter ??= nodemailer.createTransport({
      host: config.email.smtpHost,
      port: config.email.smtpPort,
      secure: config.email.smtpPort === 465,
      auth: config.email.smtpUser ? { user: config.email.smtpUser, pass: config.email.smtpPass } : undefined,
    });
    await transporter.sendMail({ from: config.email.from, to, subject, text });
    return { delivered: true, provider: 'smtp' };
  }
  if (!config.isTest) console.log(`[email:console] To: ${to} | ${subject}\n${text}\n`);
  return { delivered: false, provider: 'console' };
}

// ---------------------------------------------------------------- Translation
export interface TranslationResult {
  translatedText: string | null;
  sourceLanguage: string | null;
  targetLanguage: string;
  pronunciation: string | null;
  provider: string;
  isDemo: boolean;
  notice?: string;
  matchedPhraseId?: number;
}

const normalise = (s: string) => s.toLowerCase().replace(/[\s.,!?।॥'"—-]+/g, ' ').trim();

async function phrasebookLookup(text: string, source: string | null, target: string) {
  const rows = await query<{ phrase_id: number; english: string; language_code: string; text: string; phonetic: string }>(
    `SELECT p.id AS phrase_id, p.english, t.language_code, t.text, t.phonetic
       FROM phrases p JOIN phrase_translations t ON t.phrase_id = p.id`,
  );
  const n = normalise(text);
  // English -> local
  if (!source || source === 'en') {
    const hit = rows.find((r) => normalise(r.english) === n && r.language_code === target);
    if (hit) return { translatedText: hit.text, pronunciation: hit.phonetic, source: 'en', phraseId: hit.phrase_id };
  }
  // local -> English (or local -> other local via English)
  const local = rows.find((r) => normalise(r.text) === n && (!source || r.language_code === source));
  if (local) {
    if (target === 'en') return { translatedText: local.english, pronunciation: null, source: local.language_code, phraseId: local.phrase_id };
    const other = rows.find((r) => r.phrase_id === local.phrase_id && r.language_code === target);
    if (other) return { translatedText: other.text, pronunciation: other.phonetic, source: local.language_code, phraseId: local.phrase_id };
  }
  return null;
}

export function detectLanguageLocally(text: string): string | null {
  return guessLanguageFromScript(text);
}

export async function translate(text: string, source: string | null, target: string): Promise<TranslationResult> {
  const provider = config.translation.provider;
  const detected = source && source !== 'auto' ? source : detectLanguageLocally(text);
  const pron = (t: string | null) => (t && hasIndicScript(t) ? transliterate(t) : null);

  // The curated phrasebook is always checked first: it has reviewed-format phonetics.
  const pb = await phrasebookLookup(text, detected, target);
  if (pb) {
    return {
      translatedText: pb.translatedText, sourceLanguage: pb.source, targetLanguage: target,
      pronunciation: pb.pronunciation ?? pron(pb.translatedText), provider: 'phrasebook', isDemo: false,
      notice: 'From the YatraSetu offline phrasebook (translation not yet reviewed by a native speaker).', matchedPhraseId: pb.phraseId,
    };
  }

  if (provider === 'google' && config.translation.googleKey) {
    const body = await fetchJson(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(config.translation.googleKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, target, ...(detected && source !== 'auto' && source ? { source } : {}), format: 'text' }),
    });
    const t = body?.data?.translations?.[0];
    const out = t?.translatedText ?? null;
    return { translatedText: out, sourceLanguage: t?.detectedSourceLanguage ?? detected, targetLanguage: target, pronunciation: pron(out), provider: 'google', isDemo: false };
  }
  if (provider === 'libretranslate' && config.translation.libreUrl) {
    const body = await fetchJson(`${config.translation.libreUrl.replace(/\/$/, '')}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, source: source && source !== 'auto' ? source : 'auto', target, format: 'text', api_key: config.translation.libreKey || undefined }),
    });
    const out = body?.translatedText ?? null;
    return { translatedText: out, sourceLanguage: body?.detectedLanguage?.language ?? detected, targetLanguage: target, pronunciation: pron(out), provider: 'libretranslate', isDemo: false };
  }

  // Demo mode: no machine translation available.
  return {
    translatedText: null,
    sourceLanguage: detected,
    targetLanguage: target,
    pronunciation: hasIndicScript(text) ? transliterate(text) : null,
    provider: 'demo',
    isDemo: true,
    notice: 'Machine translation is not configured (TRANSLATION_PROVIDER=demo). Only phrasebook sentences can be translated. Configure Google Translate or LibreTranslate in .env for free-text translation.',
  };
}

// ---------------------------------------------------------------- OCR
export interface OcrResult {
  text: string;
  language: string | null;
  provider: string;
  isDemo: boolean;
  notice?: string;
}

const TESSERACT_LANGS: Record<string, string> = { hi: 'hin', ta: 'tam', te: 'tel', kn: 'kan', ml: 'mal', bn: 'ben', mr: 'mar', gu: 'guj', or: 'ori', pa: 'pan', en: 'eng' };

export async function runOcr(buf: Buffer, langHint?: string): Promise<OcrResult> {
  const provider = config.ocr.provider;
  if (provider === 'google' && config.ocr.googleVisionKey) {
    const body = await fetchJson(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(config.ocr.googleVisionKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{ image: { content: buf.toString('base64') }, features: [{ type: 'TEXT_DETECTION' }] }] }),
    });
    const ann = body?.responses?.[0];
    const text = ann?.fullTextAnnotation?.text ?? ann?.textAnnotations?.[0]?.description ?? '';
    const lang = ann?.textAnnotations?.[0]?.locale ?? guessLanguageFromScript(text);
    return { text: text.trim(), language: lang, provider: 'google-vision', isDemo: false };
  }
  if (provider === 'tesseract') {
    const langs = ['eng', ...(langHint && TESSERACT_LANGS[langHint] && langHint !== 'en' ? [TESSERACT_LANGS[langHint]] : ['hin'])].join('+');
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(langs);
      const { data } = await worker.recognize(buf);
      await worker.terminate();
      const text = (data.text ?? '').trim();
      return { text, language: guessLanguageFromScript(text), provider: 'tesseract', isDemo: false };
    } catch (err) {
      throw new HttpError(502, `Tesseract OCR failed (it downloads language data on first use — check your internet connection): ${(err as Error).message}`, 'PROVIDER_ERROR');
    }
  }
  // Demo: we cannot read the image. Return an explicitly-labelled SAMPLE so the rest of the flow can be tried.
  return {
    text: 'कृपया जूते यहाँ उतारें। मंदिर परिसर में मोबाइल फ़ोन वर्जित है।',
    language: 'hi',
    provider: 'demo',
    isDemo: true,
    notice: 'OCR is not configured (OCR_PROVIDER=demo), so your image was NOT read. This is SAMPLE text showing how results look. Set OCR_PROVIDER=tesseract (free) or google in .env.',
  };
}

/** Keyword glossary used for plain-English explanations of signs when no AI provider is configured. */
const SIGN_GLOSSARY: Array<[RegExp, string]> = [
  [/जूत|चप्पल|செருப்|చెప్పుల|ಚಪ್ಪಲ|ചെരുപ്പ|জুতো|footwear|shoe/i, 'footwear (often: remove shoes here)'],
  [/मोबाइल|फ़ोन|फोन|மொபைல்|మొబైల్|ಮೊಬೈಲ್|മൊബൈൽ|মোবাইল|mobile|phone/i, 'mobile phones'],
  [/वर्जित|निषेध|मना|अनुमति नहीं|தடை|నిషేధ|ನಿಷೇಧ|നിരോധ|নিষেধ|prohibit|not allowed/i, 'something is prohibited / not allowed'],
  [/प्रवेश|நுழைவு|ప్రవేశ|ಪ್ರವೇಶ|പ്രവേശന|প্রবেশ|entry|entrance/i, 'entry / entrance'],
  [/निकास|வெளியேறு|నిష్క్రమణ|ನಿರ್ಗಮನ|പുറത്തേക്ക്|প্রস্থান|exit/i, 'exit'],
  [/शौचालय|கழிப்பறை|మరుగుదొడ్డి|ಶೌಚಾಲಯ|ശൗചാലയ|শৌচাগার|toilet|restroom/i, 'toilets / restrooms'],
  [/टिकट|டிக்கெட்|టికెట్|ಟಿಕೆಟ್|ടിക്കറ്റ്|টিকিট|ticket/i, 'tickets'],
  [/दर्शन|தரிசன|దర్శన|ದರ್ಶನ|ദർശന|দর্শন|darshan/i, 'darshan (viewing the deity)'],
  [/प्रसाद|பிரசாத|ప్రసాద|ಪ್ರಸಾದ|പ്രസാദ|প্রসাদ|prasad/i, 'prasadam (blessed food offering)'],
  [/कैमरा|फोटो|புகைப்பட|ఫోటో|ಫೋಟೋ|ഫോട്ടോ|ছবি|camera|photo/i, 'photography / cameras'],
  [/पानी|குடிநீர்|నీరు|ನೀರು|വെള്ളം|জল|water/i, 'water'],
  [/पार्किंग|பார்க்கிங்|పార్కింగ్|ಪಾರ್ಕಿಂಗ್|പാർക്കിംഗ്|পার্কিং|parking/i, 'parking'],
  [/कतार|लाइन|வரிசை|క్యూ|ಸಾಲು|ക്യൂ|লাইন|queue|line/i, 'queue / line'],
  [/महिला|பெண்|మహిళ|ಮಹಿಳ|സ്ത്രീ|মহিলা|ladies|women/i, 'women'],
  [/पुरुष|ஆண்|పురుష|ಪುರುಷ|പുരുഷ|পুরুষ|gents|men/i, 'men'],
  [/कृपया|தயவு|దయచేసి|ದಯವಿಟ್ಟು|ദയവായി|দয়া করে|please/i, 'a polite request ("please")'],
];

export function explainSignLocally(text: string, translated: string | null): string {
  const hits = SIGN_GLOSSARY.filter(([re]) => re.test(text) || (translated ? re.test(translated) : false)).map(([, m]) => m);
  if (!hits.length) {
    return 'We could not recognise common sign keywords. Use the translation above, or ask temple staff using the Talk to Driver phrases.';
  }
  return `This text appears to be about: ${hits.join('; ')}. ${translated ? 'See the translation for the full meaning.' : ''} (Keyword-based explanation — configure an AI provider for a fuller explanation.)`.trim();
}

// ---------------------------------------------------------------- Text-to-speech
export async function synthesizeSpeech(text: string, locale: string): Promise<{ audioBase64: string; mime: string } | null> {
  if (config.tts.provider === 'google' && config.tts.googleKey) {
    const body = await fetchJson(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(config.tts.googleKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: { text }, voice: { languageCode: locale }, audioConfig: { audioEncoding: 'MP3' } }),
    });
    return { audioBase64: body.audioContent, mime: 'audio/mpeg' };
  }
  return null; // client should use the browser's built-in speech synthesis
}

export function providerStatus() {
  return {
    ai: { provider: config.ai.provider === 'anthropic' && config.ai.anthropicKey ? 'anthropic' : config.ai.provider === 'openai' && config.ai.openaiKey ? 'openai' : 'demo' },
    translation: { provider: config.translation.provider === 'google' && config.translation.googleKey ? 'google' : config.translation.provider === 'libretranslate' && config.translation.libreUrl ? 'libretranslate' : 'demo' },
    ocr: { provider: config.ocr.provider === 'google' && config.ocr.googleVisionKey ? 'google' : config.ocr.provider === 'tesseract' ? 'tesseract' : 'demo' },
    tts: { provider: config.tts.provider === 'google' && config.tts.googleKey ? 'google' : 'browser' },
    maps: {
      provider: config.maps.provider,
      tiles: config.maps.provider === 'mapbox' && config.maps.mapboxToken ? 'mapbox' : 'openstreetmap',
      mapboxToken: config.maps.provider === 'mapbox' ? config.maps.mapboxToken || null : null, // public token — safe for browser use
      nearbyLive: config.maps.nearbyLive,
    },
    storage: { provider: config.storage.provider },
    email: { provider: config.email.provider === 'smtp' && config.email.smtpHost ? 'smtp' : 'console' },
  };
}
