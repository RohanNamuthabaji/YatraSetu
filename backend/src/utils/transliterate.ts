/**
 * Approximate romanisation for Brahmic Indian scripts.
 * Indic Unicode blocks share a parallel layout, so a single offset table covers
 * Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam.
 * Output is a simple, readable pronunciation guide — not a scholarly transliteration.
 */
const BLOCKS: Array<[number, string, boolean]> = [
  // [base, name, drop final inherent 'a' (schwa deletion)]
  [0x0900, 'devanagari', true],
  [0x0980, 'bengali', true],
  [0x0a00, 'gurmukhi', true],
  [0x0a80, 'gujarati', true],
  [0x0b00, 'odia', false],
  [0x0b80, 'tamil', false],
  [0x0c00, 'telugu', false],
  [0x0c80, 'kannada', false],
  [0x0d00, 'malayalam', false],
];

const VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri', 0x0c: 'lri',
  0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};
const CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n',
  0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l',
  0x33: 'l', 0x34: 'zh', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x58: 'q', 0x59: 'kh', 0x5a: 'gh', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};
const MATRAS: Record<number, string> = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x44: 'ri', 0x45: 'e',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au',
};
const SIGNS: Record<number, string> = { 0x01: 'n', 0x02: 'n', 0x03: 'h' };
const MALAYALAM_CHILLU: Record<number, string> = { 0x7a: 'n', 0x7b: 'n', 0x7c: 'r', 0x7d: 'l', 0x7e: 'l', 0x7f: 'k' };
const VIRAMA = 0x4d;
const NUKTA = 0x3c;

function blockOf(cp: number): [number, string, boolean] | null {
  for (const b of BLOCKS) if (cp >= b[0] && cp < b[0] + 0x80) return b;
  return null;
}

export function hasIndicScript(text: string): boolean {
  for (const ch of text) if (blockOf(ch.codePointAt(0)!)) return true;
  return false;
}

export function transliterate(text: string): string {
  const chars = Array.from(text);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0)!;
    const blk = blockOf(cp);
    if (!blk) {
      out += chars[i];
      continue;
    }
    const [base, name, schwaDrop] = blk;
    const off = cp - base;
    if (CONSONANTS[off] !== undefined) {
      let c = CONSONANTS[off];
      let j = i + 1;
      // nukta modifies the previous consonant
      if (chars[j] && chars[j].codePointAt(0)! - base === NUKTA) {
        if (c === 'j') c = 'z';
        else if (c === 'ph') c = 'f';
        else if (c === 'd') c = 'r';
        j++;
      }
      const next = chars[j] ? chars[j].codePointAt(0)! - base : -1;
      const nextInBlock = chars[j] ? blockOf(chars[j].codePointAt(0)!)?.[0] === base : false;
      if (nextInBlock && MATRAS[next] !== undefined) {
        out += c + MATRAS[next];
        i = j;
      } else if (nextInBlock && next === VIRAMA) {
        out += c;
        i = j;
      } else {
        // inherent vowel
        const atWordEnd = !nextInBlock;
        out += c + (schwaDrop && atWordEnd && out.length > 0 && /[a-z]$/i.test(out) ? '' : 'a');
        i = j - 1;
      }
    } else if (VOWELS[off] !== undefined) out += VOWELS[off];
    else if (SIGNS[off] !== undefined) out += SIGNS[off];
    else if (name === 'malayalam' && MALAYALAM_CHILLU[off] !== undefined) out += MALAYALAM_CHILLU[off];
    else if (off >= 0x66 && off <= 0x6f) out += String(off - 0x66);
    else if (off === 0x64 || off === 0x65) out += '.';
    // other marks (nukta alone, length marks, avagraha) are skipped
  }
  // Capitalise first letter of each sentence for readability
  return out.replace(/(^|[.?!]\s+)([a-z])/g, (_m, p, ch) => p + ch.toUpperCase());
}

/** Script-based language guess (used when no detection API is configured). */
export function guessLanguageFromScript(text: string): string | null {
  const counts: Record<string, number> = {};
  for (const ch of text) {
    const b = blockOf(ch.codePointAt(0)!);
    if (b) counts[b[1]] = (counts[b[1]] ?? 0) + 1;
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const map: Record<string, string> = {
    devanagari: 'hi', bengali: 'bn', gurmukhi: 'pa', gujarati: 'gu', odia: 'or', tamil: 'ta', telugu: 'te', kannada: 'kn', malayalam: 'ml',
  };
  if (top) return map[top];
  if (/[Ѐ-ӿ]/.test(text)) return 'ru';
  if (/[぀-ヿ]/.test(text)) return 'ja';
  if (/[一-鿿]/.test(text)) return 'zh';
  if (/[a-z]/i.test(text)) return 'en';
  return null;
}
