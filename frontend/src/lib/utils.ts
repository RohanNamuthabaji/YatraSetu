import { get, set, del, keys } from 'idb-keyval';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const fmtDate = (d?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', opts) : '';
export const fmtTime = (t?: string | null) => (t ? t.slice(0, 5) : '');
export const titleCase = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/(^|\s)\S/g, (m) => m.toUpperCase());
export const sentence = (s: string) => {
  const t = s.toLowerCase().replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ---------------- Speech (browser text-to-speech) ----------------
export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}
export function hasVoiceFor(locale: string) {
  if (!canSpeak()) return false;
  const lang = locale.split('-')[0];
  return window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang));
}
export function speak(text: string, locale: string): boolean {
  if (!canSpeak()) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = locale;
  u.rate = 0.85;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(locale.toLowerCase().split('-')[0]));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
  return true;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function shareOrCopy(data: { title: string; text?: string; url?: string }) {
  if (navigator.share) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch {
      /* cancelled */
    }
  }
  await copyText([data.text, data.url].filter(Boolean).join('\n'));
  return 'copied';
}

// ---------------- Offline storage (IndexedDB) ----------------
export type OfflineKind = 'temple' | 'itinerary' | 'bundle';
export interface OfflineEntry<T = any> {
  key: string;
  kind: OfflineKind;
  title: string;
  savedAt: string;
  data: T;
}
const k = (kind: OfflineKind, id: string | number) => `ys:${kind}:${id}`;
export const offline = {
  async save<T>(kind: OfflineKind, id: string | number, title: string, data: T) {
    const entry: OfflineEntry<T> = { key: k(kind, id), kind, title, savedAt: new Date().toISOString(), data };
    await set(entry.key, entry);
    return entry;
  },
  async get<T>(kind: OfflineKind, id: string | number): Promise<OfflineEntry<T> | undefined> {
    try {
      return await get(k(kind, id));
    } catch {
      return undefined;
    }
  },
  async remove(kind: OfflineKind, id: string | number) {
    await del(k(kind, id));
  },
  async list(): Promise<OfflineEntry[]> {
    try {
      const all = (await keys()).filter((x) => String(x).startsWith('ys:'));
      const entries = await Promise.all(all.map((x) => get(x)));
      return (entries.filter(Boolean) as OfflineEntry[]).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    } catch {
      return [];
    }
  },
};
