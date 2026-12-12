import { useEffect, useState } from 'react';
import { Bookmark, Copy, Maximize2, Volume2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canSpeak, copyText, hasVoiceFor, speak } from '../lib/utils';
import { useToast } from './ui';

export interface PhraseData {
  id?: number | null;
  english: string;
  text: string | null;
  phonetic: string | null;
  language_code: string;
  review_status?: string;
}

export function FullScreenPhrase({ phrase, locale, onClose }: { phrase: PhraseData; locale?: string; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1200] flex flex-col bg-white p-6" role="dialog" aria-modal="true" aria-label="Phrase shown full screen">
      <div className="flex justify-between">
        <span className="text-muted">Show this screen to the person you are talking to</span>
        <button className="btn-outline" onClick={onClose}><X className="h-5 w-5" /> Close</button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
        <p className="text-[clamp(36px,9vw,88px)] font-semibold leading-tight text-ink" lang={phrase.language_code}>{phrase.text}</p>
        <p className="text-[clamp(18px,3.5vw,30px)] text-muted">{phrase.english}</p>
        {locale && canSpeak() && <button className="btn-primary px-6 py-4 text-lg" onClick={() => speak(phrase.text!, locale)}><Volume2 className="h-6 w-6" /> Play aloud</button>}
      </div>
    </div>
  );
}

export function PhraseCard({ phrase, locale, large = false }: { phrase: PhraseData; locale?: string; large?: boolean }) {
  const { user } = useAuth();
  const toast = useToast();
  const [full, setFull] = useState(false);
  const voiceOk = locale ? hasVoiceFor(locale) : false;
  if (!phrase.text) {
    return (
      <div className="panel p-4">
        <p className="font-medium">{phrase.english}</p>
        <p className="mt-1 text-sm text-muted">No phrasebook translation for this language yet.</p>
      </div>
    );
  }
  return (
    <div className="panel flex flex-col p-4">
      <p className="text-[15px] text-muted">{phrase.english}</p>
      <p className={large ? 'mt-1 text-[28px] font-semibold leading-snug' : 'mt-1 text-[22px] font-semibold leading-snug'} lang={phrase.language_code}>{phrase.text}</p>
      {phrase.phonetic && <p className="mt-1 text-[16px] italic text-ink-3">Say: {phrase.phonetic}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {locale && canSpeak() && (
          <button className="btn-outline btn-sm" onClick={() => { speak(phrase.text!, locale); if (!voiceOk) toast('Your device may not have a voice for this language — read the pronunciation instead', 'info'); }}>
            <Volume2 className="h-4 w-4" /> Listen
          </button>
        )}
        <button className="btn-outline btn-sm" onClick={async () => toast((await copyText(phrase.text!)) ? 'Copied' : 'Copy failed', 'info')}><Copy className="h-4 w-4" /> Copy</button>
        <button className="btn-outline btn-sm" onClick={() => setFull(true)}><Maximize2 className="h-4 w-4" /> Show</button>
        {user && (
          <button className="btn-ghost btn-sm" onClick={async () => {
            try { await api('/language/saved-phrases', { body: { phraseId: phrase.id ?? null, languageCode: phrase.language_code, english: phrase.english, translated: phrase.text, phonetic: phrase.phonetic } }); toast('Saved to My Yatra'); } catch (e) { toast((e as Error).message, 'error'); }
          }}><Bookmark className="h-4 w-4" /> Save</button>
        )}
      </div>
      {full && <FullScreenPhrase phrase={phrase} locale={locale} onClose={() => setFull(false)} />}
    </div>
  );
}

/** Language picker limited to languages that have phrasebook entries. */
export function usePhraseLanguages() {
  const [langs, setLangs] = useState<any[]>([]);
  useEffect(() => { api('/language/languages').then((r) => setLangs(r.languages)).catch(() => setLangs([])); }, []);
  return langs;
}
