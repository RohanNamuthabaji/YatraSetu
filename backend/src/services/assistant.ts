/**
 * Yatra AI — the in-app assistant.
 * 1. Grounds every question in YatraSetu data (temples, timings, rules, facilities, festivals, guides, phrases).
 * 2. If an LLM provider is configured, the model answers using ONLY that context.
 * 3. Otherwise a deterministic demo engine composes the answer from the same data — clearly labelled.
 */
import { query } from '../db/pool.js';
import { getAIProvider, type ChatMessage } from '../providers/ai.js';
import { generatePlan } from './planner.js';
import { getTempleFull } from './temples.js';

export interface AssistantAction {
  label: string;
  href: string;
}
export interface AssistantReply {
  content: string;
  provider: string;
  isDemo: boolean;
  actions: AssistantAction[];
  contextTemples: { id: number; slug: string; name: string }[];
}

let templeIndex: { id: number; slug: string; name: string; alt: string; city: string; city_id: number; tags: string[] }[] | null = null;
let indexAt = 0;
async function getIndex() {
  if (!templeIndex || Date.now() - indexAt > 60_000) {
    templeIndex = await query(
      `SELECT t.id, t.slug, t.name, coalesce(t.alt_names,'') AS alt, c.name AS city, c.id AS city_id, t.deity_tags AS tags
         FROM temples t JOIN cities c ON c.id = t.city_id WHERE t.is_published`,
    );
    indexAt = Date.now();
  }
  return templeIndex;
}

const GENERIC_WORDS = new Set(['temple', 'mandir', 'shri', 'sri', 'shree', 'sree', 'swamy', 'swami', 'the', 'of', 'and', 'devi', 'lord', 'jyotirlinga', 'maa', 'mata']);
function significantTokens(s: string) {
  return s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !GENERIC_WORDS.has(w));
}

/** Finds temples mentioned in the question by name, alternate name or city. */
export async function findMentionedTemples(question: string) {
  const q = question.toLowerCase();
  const idx = await getIndex();
  const scored = idx
    .map((t) => {
      let score = 0;
      if (q.includes(t.name.toLowerCase())) score += 10;
      for (const alt of t.alt.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean)) if (q.includes(alt)) score += 8;
      for (const tok of significantTokens(`${t.name} ${t.alt}`)) if (new RegExp(`\\b${tok}\\b`).test(q)) score += 3;
      if (new RegExp(`\\b${t.city.toLowerCase().split(' ')[0]}\\b`).test(q)) score += 2;
      return { t, score };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((x) => x.t);
}

async function mentionedPlace(question: string) {
  const q = question.toLowerCase();
  const cities = await query<{ name: string; slug: string }>('SELECT name, slug FROM cities');
  const city = cities.find((c) => new RegExp(`\\b${c.name.toLowerCase().split(' ')[0]}\\b`).test(q));
  if (city) return city.name;
  const states = await query<{ name: string }>('SELECT name FROM states');
  return states.find((s) => q.includes(s.name.toLowerCase()))?.name ?? null;
}

function fmtTime(t: string | null) {
  return t ? t.slice(0, 5) : '';
}
const statusLabel = (s: string) =>
  ({ VERIFIED_OFFICIAL: 'verified', RECENTLY_UPDATED: 'recently updated', PENDING_VERIFICATION: 'pending verification', REPORTED_OUTDATED: 'reported as outdated' })[s] ?? s;

type Intent = 'PLAN' | 'TIMINGS' | 'DRESS' | 'HISTORY' | 'ACCESS' | 'NEARBY' | 'REACH' | 'FESTIVAL' | 'TIPS' | 'SAFETY' | 'PHRASE' | 'GREETING' | 'GENERAL';
export function detectIntent(q: string): Intent {
  const s = q.toLowerCase();
  if (/\b(plan|itinerary|trip|days?)\b/.test(s) && /\b(\d+|one|two|three|four|five|six|seven|week|days?)\b/.test(s) && /plan|itinerary|trip/.test(s)) return 'PLAN';
  if (/timing|open|close|hours|darshan time|when can i visit|what time|aarti/.test(s)) return 'TIMINGS';
  if (/wear|dress|cloth|attire|saree|dhoti|jeans|shorts/.test(s)) return 'DRESS';
  if (/elder|old age|senior|wheelchair|disab|accessib|facilit|parking|restroom|toilet|cloak|locker/.test(s)) return 'ACCESS';
  if (/nearby|near |around|close to|other temples/.test(s)) return 'NEARBY';
  if (/reach|get to|how do i go|directions|route|transport|airport|railway|station|bus/.test(s)) return 'REACH';
  if (/festival|celebrat|utsav|event|mela|yatra season/.test(s)) return 'FESTIVAL';
  if (/history|built|significance|story|legend|about|architecture|who built/.test(s)) return 'HISTORY';
  if (/know before|tips|should i know|rules|prepare|before visiting|allowed|phone|camera|photo/.test(s)) return 'TIPS';
  if (/safe|scam|fraud|fake|emergency|police|lost|help|hospital|official/.test(s)) return 'SAFETY';
  if (/how (do|to) (i )?say|translate|in (hindi|tamil|telugu|kannada|malayalam|bengali)/.test(s)) return 'PHRASE';
  if (/^(hi|hello|namaste|hey|vanakkam)\b/.test(s)) return 'GREETING';
  return 'GENERAL';
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, week: 7 };
function parseDays(q: string): number {
  const m = q.match(/(\d+)\s*-?\s*days?/i) ?? q.match(/(\d+)/);
  if (m) return Math.min(14, Math.max(1, Number(m[1])));
  for (const [w, n] of Object.entries(WORD_NUM)) if (new RegExp(`\\b${w}\\b`, 'i').test(q)) return n;
  return 3;
}

async function buildDemoAnswer(question: string, intent: Intent, temples: any[], place: string | null): Promise<{ content: string; actions: AssistantAction[] }> {
  const t = temples[0];
  const actions: AssistantAction[] = [];
  if (t) actions.push({ label: `Open ${t.name}`, href: `/temples/${t.slug}` });
  const verifyNote = t
    ? `\n\n_Information status: ${statusLabel(t.verification_status)}. ${t.official_website ? `Confirm on the official website: ${t.official_website}` : 'Please confirm with the temple authority before travelling.'}_`
    : '';

  switch (intent) {
    case 'GREETING':
      return { content: 'Namaste! 🙏 I am Yatra AI. Ask me about temple timings, dress codes, history, nearby temples, festivals, accessibility, or say "Plan a 3-day pilgrimage to Varanasi".', actions: [{ label: 'Explore temples', href: '/explore' }, { label: 'Plan a yatra', href: '/plan' }] };
    case 'PLAN': {
      const days = parseDays(question);
      const dest = place ?? t?.city_name ?? null;
      if (!dest) return { content: 'Which city, state or temple would you like to visit? For example: "Plan a 3-day pilgrimage to Madurai".', actions: [{ label: 'Open the Yatra Planner', href: '/plan' }] };
      const elderly = /elder|parent|senior|grand/i.test(question);
      const kids = /child|kid/i.test(question);
      const plan = await generatePlan({ destination: dest, days, travellers: 2, withElderly: elderly, withChildren: kids });
      const byDay = new Map<number, string[]>();
      for (const it of plan.items) {
        if (!['TEMPLE', 'ATTRACTION', 'MEAL'].includes(it.item_type)) continue;
        const line = `${it.start_time ?? ''} ${it.item_type === 'TEMPLE' ? '🛕' : it.item_type === 'MEAL' ? '🍽️' : '📍'} ${it.place_name}`.trim();
        byDay.set(it.day_number, [...(byDay.get(it.day_number) ?? []), line]);
      }
      const body = [...byDay.entries()].map(([d, lines]) => `**Day ${d}**\n${lines.map((l) => `- ${l}`).join('\n')}`).join('\n\n');
      return {
        content: `Here is a suggested **${plan.title}**${elderly ? ' (paced for elderly travellers)' : ''}:\n\n${body}\n\n${plan.warnings.map((w) => `⚠️ ${w}`).join('\n')}\n\n_${plan.estimateNotice}_`,
        actions: [{ label: 'Customise & save in Planner', href: `/plan?destination=${encodeURIComponent(dest)}&days=${days}` }],
      };
    }
    case 'TIMINGS':
      if (!t) return { content: 'Which temple do you mean? Tell me the temple name, e.g. "Meenakshi temple timings".', actions: [{ label: 'Search temples', href: '/explore' }] };
      return {
        content: `**${t.name} — timings**\n${t.timings.length ? t.timings.map((x: any) => `- ${x.label}: ${x.start_time ? `${fmtTime(x.start_time)}–${fmtTime(x.end_time)}` : 'see notes'}${x.notes ? ` (${x.notes})` : ''} — _${statusLabel(x.verification_status)}_`).join('\n') : '- No timings recorded yet.'}\n\nTimings change on festival days and for special rituals.${verifyNote}`,
        actions,
      };
    case 'DRESS': {
      if (!t) {
        const g = (await query(`SELECT points FROM guide_articles WHERE slug = 'temple-etiquette'`))[0];
        return { content: `**General temple dress etiquette**\n${(g?.points ?? []).map((p: string) => `- ${p}`).join('\n')}\n\nTell me a temple name for its specific dress code.`, actions: [{ label: 'Etiquette guide', href: '/safety#guides' }] };
      }
      const dress = t.rules.filter((r: any) => ['DRESS_CODE', 'ENTRY', 'FOOTWEAR'].includes(r.category));
      return { content: `**What to wear at ${t.name}**\n${dress.length ? dress.map((r: any) => `- **${r.title}:** ${r.description}`).join('\n') : '- No specific dress code recorded. Modest clothing covering shoulders and knees is the safe choice at Indian temples.'}${verifyNote}`, actions };
    }
    case 'ACCESS': {
      if (!t) return { content: 'Tell me which temple you are planning to visit and I will list recorded facilities for elderly and differently-abled visitors. You can also use the "Elderly-friendly" and "Wheelchair" filters in Explore.', actions: [{ label: 'Explore with filters', href: '/explore?elderly=true' }] };
      const fac = t.facilities.map((f: any) => `- ${f.facility.replace(/_/g, ' ').toLowerCase()}: ${f.availability.replace('_', ' ').toLowerCase()} (${statusLabel(f.verification_status)})`).join('\n');
      return {
        content: `**${t.name} — accessibility & facilities**\n- Elderly-friendly (editorial assessment): ${t.elderly_friendly ? 'yes' : 'not recommended / strenuous'}\n- Wheelchair access: ${t.wheelchair_access.toLowerCase()}\n${fac || '- No facility data recorded yet.'}\n\nOnly items marked "verified" are confirmed by an administrator.${verifyNote}`,
        actions,
      };
    }
    case 'NEARBY': {
      if (!t) return { content: 'Share a temple name, or open the Map and allow location access to see temples near you.', actions: [{ label: 'Open map', href: '/map' }] };
      const near = t.nearby.slice(0, 5);
      const attr = t.places.filter((p: any) => p.category === 'ATTRACTION').slice(0, 4);
      return {
        content: `**Near ${t.name}**\n${near.length ? near.map((n: any) => `- 🛕 ${n.name} — ~${n.distance_km} km (straight-line)`).join('\n') : '- No other temples in YatraSetu within 200 km.'}${attr.length ? `\n\n**Attractions**\n${attr.map((a: any) => `- 📍 ${a.name} — ~${a.distance_km} km`).join('\n')}` : ''}\n\nFor hospitals, police and ATMs nearby use the Map's "Nearby services".`,
        actions: [...actions, { label: 'Nearby on map', href: `/map?lat=${t.latitude}&lng=${t.longitude}` }],
      };
    }
    case 'REACH':
      if (!t) return { content: 'Which temple are you trying to reach? I can share transport notes and open directions in Google Maps.', actions: [{ label: 'Open map', href: '/map' }] };
      return {
        content: `**Getting to ${t.name}**\n${t.transport_info ?? ''}\n\n${t.transport_notes ? `**Around ${t.city_name}:** ${t.transport_notes}` : ''}\n\nDistances marked "estimate" are approximate. YatraSetu does not book rides — use the direction and ride-app links on the temple page.`,
        actions: [...actions, { label: 'Directions (Google Maps)', href: `https://www.google.com/maps/dir/?api=1&destination=${t.latitude},${t.longitude}` }],
      };
    case 'FESTIVAL': {
      const rows = t
        ? t.festivals
        : await query(`SELECT name, start_date, end_date, date_status FROM festivals WHERE coalesce(end_date,start_date) >= CURRENT_DATE ORDER BY start_date LIMIT 6`);
      const label = (s: string) => (s === 'CONFIRMED' ? 'confirmed' : s === 'APPROXIMATE' ? 'approximate date' : 'awaiting official confirmation');
      return {
        content: `**Upcoming festivals${t ? ` at ${t.name}` : ''}**\n${rows.length ? rows.map((f: any) => `- ${f.name}: ${f.start_date}${f.end_date ? ` → ${f.end_date}` : ''} (${label(f.date_status)})`).join('\n') : '- None recorded.'}\n\nMost Hindu festival dates follow the lunar calendar — always confirm with the temple.`,
        actions: [...actions, { label: 'Festival calendar', href: '/festivals' }],
      };
    }
    case 'HISTORY':
      if (!t) return { content: 'Which temple would you like to know about? Try "History of Brihadeeswarar temple".', actions: [{ label: 'Explore temples', href: '/explore' }] };
      return {
        content: `**${t.name}**\n${t.description ?? t.short_description}\n\n**History:** ${t.history ?? '—'}\n\n**Significance:** ${t.significance ?? '—'}${t.architecture ? `\n\n**Architecture:** ${t.architecture}` : ''}${verifyNote}`,
        actions,
      };
    case 'TIPS':
      if (!t) {
        const g = (await query(`SELECT title, points FROM guide_articles WHERE slug IN ('temple-etiquette','fake-guides') ORDER BY sort_order`));
        return { content: g.map((x: any) => `**${x.title}**\n${x.points.map((p: string) => `- ${p}`).join('\n')}`).join('\n\n'), actions: [{ label: 'Safety & scams guide', href: '/safety' }] };
      }
      return {
        content: `**Before visiting ${t.name}**\n${t.rules.map((r: any) => `- **${r.title}:** ${r.description}`).join('\n') || '- Remove footwear and dress modestly.'}\n- **Best time:** ${t.best_time_to_visit ?? 'Early morning on weekdays'}\n- **Allow about:** ${Math.round(t.typical_visit_minutes / 60 * 10) / 10} hours\n- Book special darshan only via official channels${t.official_website ? ` (${t.official_website})` : ''}.${verifyNote}`,
        actions,
      };
    case 'SAFETY': {
      const contacts = await query(`SELECT name, number FROM emergency_contacts WHERE scope = 'NATIONAL' ORDER BY sort_order LIMIT 4`);
      return {
        content: `**Safety help**\n${contacts.map((c: any) => `- ${c.name}: **${c.number}**`).join('\n')}\n\nIf you are lost, stay in a crowded, staffed area and go to a temple help desk or police booth. Book darshan and donations only through official websites — use "Is This Official?" to check a link.\n\n_YatraSetu cannot contact emergency services for you._`,
        actions: [{ label: 'Emergency & safety', href: '/safety' }, { label: 'Is this official?', href: '/safety#official' }, { label: 'Lost & found', href: '/lost-found' }],
      };
    }
    case 'PHRASE': {
      const langMatch = question.toLowerCase().match(/hindi|tamil|telugu|kannada|malayalam|bengali/);
      const code = { hindi: 'hi', tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml', bengali: 'bn' }[langMatch?.[0] ?? 'hindi'] ?? 'hi';
      const rows = await query(
        `SELECT p.english, t.text, t.phonetic FROM phrases p JOIN phrase_translations t ON t.phrase_id = p.id AND t.language_code = $1`,
        [code],
      );
      const words = question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      const best = rows
        .map((r: any) => ({ r, s: words.filter((w) => r.english.toLowerCase().includes(w)).length }))
        .sort((a, b) => b.s - a.s)[0];
      if (best && best.s > 0) return { content: `**${best.r.english}**\n\n${best.r.text}\n\n_Say: ${best.r.phonetic}_\n\n(Phrasebook translation, not yet reviewed by a native speaker.)`, actions: [{ label: 'Talk to Driver', href: '/talk' }] };
      return { content: 'Open **Talk to Driver** for ready-made phrases with pronunciation and audio, or the **Translator** for your own sentences.', actions: [{ label: 'Talk to Driver', href: '/talk' }, { label: 'Translator', href: '/translate' }] };
    }
    default:
      if (t) return buildDemoAnswer(question, 'HISTORY', temples, place);
      return {
        content: 'I can help with:\n- Temple history, timings, dress codes and rules\n- Facilities for elderly and wheelchair users\n- Nearby temples and attractions\n- Festivals\n- Planning a multi-day yatra\n- Safety tips and local-language phrases\n\nTry: "What should I wear at Guruvayur?" or "Plan a 2-day trip to Madurai".',
        actions: [{ label: 'Explore temples', href: '/explore' }],
      };
  }
}

const SYSTEM_PROMPT = `You are Yatra AI, the assistant inside YatraSetu — a pilgrimage and temple-travel companion for India.
Rules:
- Answer using the CONTEXT JSON provided (YatraSetu's database). If something is not in the context, say you don't have verified information and suggest checking the temple's official source.
- Each record has a verification_status. Never present PENDING_VERIFICATION or REPORTED_OUTDATED information as confirmed; mention its status when giving timings, rules or facilities.
- Never invent phone numbers, websites, prices, live travel times, crowd levels or booking availability. Distances from context are estimates.
- YatraSetu cannot book rides, process payments or contact emergency services. For emergencies tell users to dial 112.
- Be warm, concise and practical. Use short Markdown lists. Respect all faiths.`;

export async function answerQuestion(question: string, history: ChatMessage[], contextTempleId?: number | null, userPrefs?: Record<string, unknown> | null): Promise<AssistantReply> {
  const mentioned = await findMentionedTemples(question);
  const ids = [...new Set([...(contextTempleId ? [contextTempleId] : []), ...mentioned.map((m) => m.id)])].slice(0, 3);
  // A temple named in the question takes precedence over the page context.
  if (mentioned.length && contextTempleId && mentioned[0].id !== contextTempleId) ids.sort((a) => (a === mentioned[0].id ? -1 : 1));
  const temples = (await Promise.all(ids.map((id) => getTempleFull(id)))).filter(Boolean) as any[];
  const place = await mentionedPlace(question);
  const intent = detectIntent(question);
  const contextTemples = temples.map((t) => ({ id: t.id, slug: t.slug, name: t.name }));

  const provider = getAIProvider();
  if (!provider) {
    const { content, actions } = await buildDemoAnswer(question, intent, temples, place);
    return { content, actions, provider: 'demo', isDemo: true, contextTemples };
  }

  // Build compact grounded context for the LLM.
  const ctx: Record<string, unknown> = {
    temples: temples.map((t) => ({
      name: t.name, deity: t.main_deity, city: t.city_name, state: t.state_name, description: t.description, history: t.history,
      significance: t.significance, architecture: t.architecture, traditions: t.traditions, transport: t.transport_info,
      best_time: t.best_time_to_visit, official_website: t.official_website, verification_status: t.verification_status,
      elderly_friendly: t.elderly_friendly, wheelchair_access: t.wheelchair_access,
      timings: t.timings.map((x: any) => ({ label: x.label, start: x.start_time, end: x.end_time, notes: x.notes, status: x.verification_status })),
      rules: t.rules.map((x: any) => ({ category: x.category, title: x.title, description: x.description, status: x.verification_status })),
      facilities: t.facilities.map((x: any) => ({ facility: x.facility, availability: x.availability, status: x.verification_status })),
      festivals: t.festivals, nearby: t.nearby.slice(0, 5).map((n: any) => ({ name: n.name, distance_km_estimate: n.distance_km })),
      attractions: t.places.slice(0, 5).map((p: any) => ({ name: p.name, distance_km_estimate: p.distance_km })),
    })),
    user_preferences: userPrefs ?? null,
  };
  if (intent === 'PLAN') {
    const dest = place ?? temples[0]?.city_name;
    if (dest) {
      try {
        ctx.generated_plan = await generatePlan({ destination: dest, days: parseDays(question), travellers: 2, withElderly: /elder|parent|senior/i.test(question) });
      } catch { /* ignore */ }
    }
  }
  if (intent === 'SAFETY') ctx.emergency_contacts = await query(`SELECT name, number, description, verification_status FROM emergency_contacts ORDER BY sort_order`);
  if (intent === 'FESTIVAL' && !temples.length) ctx.upcoming_festivals = await query(`SELECT name, start_date, end_date, date_status FROM festivals WHERE coalesce(end_date,start_date) >= CURRENT_DATE ORDER BY start_date LIMIT 10`);

  const system = `${SYSTEM_PROMPT}\n\nCONTEXT:\n${JSON.stringify(ctx).slice(0, 24000)}`;
  const content = await provider.complete(system, [...history.slice(-8), { role: 'user', content: question }]);
  const actions: AssistantAction[] = temples.map((t) => ({ label: `Open ${t.name}`, href: `/temples/${t.slug}` }));
  if (intent === 'PLAN') actions.push({ label: 'Open the Yatra Planner', href: '/plan' });
  return { content, actions, provider: provider.name, isDemo: false, contextTemples };
}
