import crypto from 'node:crypto';
import { query, type Queryable, pool } from '../db/pool.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateCaseCode(type: 'LOST' | 'FOUND'): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `YS-${type === 'LOST' ? 'L' : 'F'}-${new Date().getFullYear()}-${s}`;
}

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'with', 'of', 'in', 'on', 'at', 'my', 'it', 'is', 'was', 'near', 'for', 'to', 'from', 'colour', 'color']);
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9ऀ-෿]+/).filter((w) => w.length > 2 && !STOP.has(w)));

export interface MatchCandidate {
  id: number;
  case_code: string;
  item_name: string;
  category: string;
  occurred_on: string;
  temple_name: string | null;
  location_text: string | null;
  score: number;
  reasons: string[];
}

/** Finds opposite-type open cases likely to describe the same item. Contact details are never included. */
export async function findMatches(caseId: number, db: Queryable = pool): Promise<MatchCandidate[]> {
  const [c] = await query(
    `SELECT lf.*, t.city_id FROM lost_found_cases lf LEFT JOIN temples t ON t.id = lf.temple_id WHERE lf.id = $1`,
    [caseId],
    db,
  );
  if (!c) return [];
  const others = await query(
    `SELECT lf.id, lf.case_code, lf.item_name, lf.category, lf.description, lf.occurred_on, lf.temple_id, lf.location_text,
            t.name AS temple_name, t.city_id
       FROM lost_found_cases lf LEFT JOIN temples t ON t.id = lf.temple_id
      WHERE lf.case_type <> $1 AND lf.status NOT IN ('RETURNED','CLOSED') AND lf.id <> $2
        AND abs(lf.occurred_on - $3::date) <= 14`,
    [c.case_type, c.id, c.occurred_on],
    db,
  );
  const mine = words(`${c.item_name} ${c.description} ${c.location_text ?? ''}`);
  const results: MatchCandidate[] = [];
  for (const o of others) {
    let score = 0;
    const reasons: string[] = [];
    if (o.category === c.category) { score += 35; reasons.push('Same category'); }
    if (c.temple_id && o.temple_id === c.temple_id) { score += 30; reasons.push('Same temple'); }
    else if (c.city_id && o.city_id === c.city_id) { score += 15; reasons.push('Same city'); }
    const days = Math.abs((new Date(o.occurred_on).getTime() - new Date(c.occurred_on).getTime()) / 86400000);
    const dateScore = Math.max(0, 15 - days * 2);
    if (dateScore > 0) { score += dateScore; reasons.push(days === 0 ? 'Same day' : `${days} day(s) apart`); }
    const theirs = words(`${o.item_name} ${o.description} ${o.location_text ?? ''}`);
    const overlap = [...mine].filter((w) => theirs.has(w));
    if (overlap.length) { score += Math.min(20, overlap.length * 5); reasons.push(`Similar description: ${overlap.slice(0, 4).join(', ')}`); }
    if (score >= 50) {
      results.push({ id: o.id, case_code: o.case_code, item_name: o.item_name, category: o.category, occurred_on: o.occurred_on, temple_name: o.temple_name, location_text: o.location_text, score: Math.round(score), reasons });
    }
  }
  return results.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** Masks contact details for anyone who is not the owner or an administrator. */
export function maskContact(row: Record<string, any>) {
  const maskPhone = (p: string | null) => (p ? p.replace(/\d(?=\d{2})/g, '•') : null);
  const maskEmail = (e: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1•••$2') : null);
  return { ...row, contact_phone: maskPhone(row.contact_phone), contact_email: maskEmail(row.contact_email), contact_name: row.contact_name ? `${row.contact_name[0]}.` : null };
}
