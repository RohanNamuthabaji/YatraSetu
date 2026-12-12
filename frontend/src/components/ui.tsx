import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, CheckCircle2, Clock, Info, Loader2, RefreshCw, X } from 'lucide-react';
import { cx } from '../lib/utils';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-muted" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> <span>{label}…</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error | string; onRetry?: () => void }) {
  const msg = typeof error === 'string' ? error : error.message;
  return (
    <div className="panel flex flex-col items-start gap-3 border-kumkum/30 bg-kumkum-soft/40 p-5" role="alert">
      <div className="flex items-center gap-2 font-semibold text-kumkum">
        <AlertTriangle className="h-5 w-5" /> Something didn’t load
      </div>
      <p className="text-ink-2">{msg}</p>
      {onRetry && (
        <button className="btn-outline btn-sm" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel flex flex-col items-start gap-2 border-dashed p-6">
      {icon && <div className="text-ink-3">{icon}</div>}
      <h3 className="text-lg">{title}</h3>
      {children && <div className="text-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-3xl md:text-[40px]">{title}</h1>
        {intro && <p className="mt-2 text-[17px] text-muted">{intro}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

const VMAP: Record<string, { label: string; cls: string; icon: ReactNode; hint: string }> = {
  VERIFIED_OFFICIAL: { label: 'Verified', cls: 'bg-tulsi-soft text-tulsi border-tulsi/30', icon: <BadgeCheck className="h-3.5 w-3.5" />, hint: 'Confirmed against an official source by a YatraSetu administrator.' },
  RECENTLY_UPDATED: { label: 'Recently updated', cls: 'bg-[#e6ecfa] text-ink-2 border-ink-3/30', icon: <CheckCircle2 className="h-3.5 w-3.5" />, hint: 'Updated by the temple administration and approved recently.' },
  PENDING_VERIFICATION: { label: 'Not yet verified', cls: 'bg-marigold-soft text-marigold-deep border-marigold/40', icon: <Clock className="h-3.5 w-3.5" />, hint: 'Not confirmed by an official source. Check before you travel.' },
  REPORTED_OUTDATED: { label: 'Reported outdated', cls: 'bg-kumkum-soft text-kumkum border-kumkum/30', icon: <AlertTriangle className="h-3.5 w-3.5" />, hint: 'A visitor reported this may be out of date. Under review.' },
};

export function VerificationBadge({ status, compact = false }: { status: string; compact?: boolean }) {
  const v = VMAP[status] ?? VMAP.PENDING_VERIFICATION;
  return (
    <span title={v.hint} className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', v.cls)}>
      {v.icon}
      {!compact && v.label}
    </span>
  );
}
export const verificationHint = (s: string) => VMAP[s]?.hint ?? '';

export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode; className?: string }) {
  const map = {
    info: 'border-ink-3/20 bg-[#eef1f8] text-ink-2',
    warn: 'border-marigold/40 bg-marigold-soft text-[#6b4a12]',
    danger: 'border-kumkum/30 bg-kumkum-soft text-kumkum',
    ok: 'border-tulsi/30 bg-tulsi-soft text-tulsi',
  };
  const Icon = tone === 'danger' || tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={cx('flex gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[15px]', map[tone], className)}>
      <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-xl">{title}</h2>
          <button className="btn-ghost -m-2 p-2" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="-mx-4 mb-5 overflow-x-auto px-4" role="tablist">
      <div className="flex w-max gap-1 border-b border-stone">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={value === t.id}
            onClick={() => onChange(t.id)}
            className={cx('-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[15px] font-medium', value === t.id ? 'border-marigold text-ink' : 'border-transparent text-muted hover:text-ink')}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 rounded-full bg-stone px-1.5 text-xs text-ink-2">{t.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-sm text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-kumkum">{error}</span>}
    </label>
  );
}

/** Minimal, safe Markdown renderer for assistant replies (bold, italics, lists, links). No HTML injection. */
export function MiniMarkdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  const inline = (s: string, key: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*|_[^_]+_|https?:\/\/\S+)/g).filter(Boolean).map((part, i) => {
      if (part.startsWith('**')) return <strong key={key + i}>{part.slice(2, -2)}</strong>;
      if (part.startsWith('_') && part.endsWith('_')) return <em key={key + i} className="text-muted">{part.slice(1, -1)}</em>;
      if (/^https?:\/\//.test(part)) return <a key={key + i} href={part} target="_blank" rel="noreferrer" className="underline decoration-marigold underline-offset-2">{part}</a>;
      return <span key={key + i}>{part}</span>;
    });
  return (
    <div className="prose-ys">
      {blocks.map((b, bi) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*- /.test(l) || !l.trim())) {
          return <ul key={bi}>{lines.filter((l) => l.trim()).map((l, li) => <li key={li}>{inline(l.replace(/^\s*- /, ''), `${bi}-${li}-`)}</li>)}</ul>;
        }
        const [head, ...rest] = lines;
        if (rest.length && rest.every((l) => /^\s*- /.test(l))) {
          return (
            <div key={bi}>
              <p>{inline(head, `${bi}h`)}</p>
              <ul>{rest.map((l, li) => <li key={li}>{inline(l.replace(/^\s*- /, ''), `${bi}-${li}-`)}</li>)}</ul>
            </div>
          );
        }
        return <p key={bi}>{lines.map((l, li) => <span key={li}>{inline(l, `${bi}-${li}-`)}{li < lines.length - 1 && <br />}</span>)}</p>;
      })}
    </div>
  );
}

// ---------------- Toasts ----------------
interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[1100] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto rounded-xl px-4 py-2.5 text-[15px] shadow-lg', t.tone === 'error' ? 'bg-kumkum text-white' : t.tone === 'info' ? 'bg-ink-2 text-white' : 'bg-ink text-white')}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-4 inline-block text-sm text-muted hover:text-ink">
      ‹ {children}
    </Link>
  );
}
