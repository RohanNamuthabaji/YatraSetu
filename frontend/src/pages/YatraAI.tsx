import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot, MessageSquarePlus, Send, Trash2 } from 'lucide-react';
import { MiniMarkdown, Notice, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx, fmtDate } from '../lib/utils';

interface Msg { role: 'user' | 'assistant'; content: string; actions?: { label: string; href: string }[]; provider?: string; isDemo?: boolean }

const SUGGESTIONS = [
  'What is the history of Brihadeeswarar temple?',
  'What are the timings at Kashi Vishwanath?',
  'What should I wear at Padmanabhaswamy temple?',
  'Are there facilities for elderly visitors at Tirumala?',
  'Which temples are near Madurai?',
  'Plan a 3 day pilgrimage to Tamil Nadu with my parents',
  'How can I reach Kedarnath?',
  'What festivals are celebrated at Puri?',
];

export default function YatraAI() {
  const { user } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [templeId, setTempleId] = useState<number | null>(sp.get('temple') ? Number(sp.get('temple')) : null);
  const endRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  const loadHistory = () => user && api('/ai/conversations').then((r) => setHistory(r.conversations)).catch(() => undefined);
  useEffect(() => { loadHistory(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: q }]);
    setBusy(true);
    try {
      const r = await api('/ai/chat', { body: { message: q, conversationId, templeId } });
      if (r.conversationId) setConversationId(r.conversationId);
      if (!templeId && r.reply.contextTemples?.[0]) setTempleId(r.reply.contextTemples[0].id);
      setMessages((m) => [...m, { role: 'assistant', content: r.reply.content, actions: r.reply.actions, provider: r.reply.provider, isDemo: r.reply.isDemo }]);
      loadHistory();
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: `Sorry — ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const q = sp.get('q');
    if (q && !sentInitial.current) {
      sentInitial.current = true;
      send(q);
      const n = new URLSearchParams(sp);
      n.delete('q');
      setSp(n, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openConversation = async (id: string) => {
    const r = await api(`/ai/conversations/${id}`);
    setConversationId(id);
    setTempleId(r.conversation.context_temple_id);
    setMessages(r.messages.map((m: any) => ({ role: m.role, content: m.content, actions: m.metadata?.actions, provider: m.provider, isDemo: m.metadata?.isDemo })));
  };
  const newChat = () => { setConversationId(null); setMessages([]); setTempleId(null); };

  const isDemo = messages.some((m) => m.isDemo);

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <aside className="hidden lg:block">
        <button className="btn-outline w-full" onClick={newChat}><MessageSquarePlus className="h-4 w-4" /> New conversation</button>
        <h2 className="mb-2 mt-6 text-sm font-semibold text-muted">Your conversations</h2>
        {!user && <p className="text-sm text-muted"><Link to="/login?next=/ai" className="underline">Log in</Link> to keep your conversation history.</p>}
        <ul className="space-y-1">
          {history.map((c) => (
            <li key={c.id} className={cx('group flex items-center rounded-lg', c.id === conversationId ? 'bg-white ring-1 ring-stone' : 'hover:bg-white')}>
              <button className="flex-1 truncate px-3 py-2 text-left text-sm" onClick={() => openConversation(c.id)} title={c.title}>
                {c.title}
                <span className="block text-xs text-muted">{fmtDate(c.updated_at)}</span>
              </button>
              <button className="p-2 text-muted opacity-0 hover:text-kumkum group-hover:opacity-100" aria-label="Delete conversation" onClick={async () => { await api(`/ai/conversations/${c.id}`, { method: 'DELETE' }); if (c.id === conversationId) newChat(); loadHistory(); toast('Conversation deleted'); }}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-[70vh] flex-col">
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-3xl"><Bot className="h-8 w-8 text-marigold-deep" /> Yatra AI</h1>
          <button className="btn-ghost btn-sm lg:hidden" onClick={newChat}><MessageSquarePlus className="h-4 w-4" /> New</button>
        </div>
        <p className="mt-1 text-muted">Ask about temples, timings, dress codes, accessibility, festivals, routes and safety. Answers draw on the application records and say when information is unverified.</p>
        {isDemo && <Notice tone="info" className="mt-3">Demo assistant: answers are composed from the application database without a language model. Add an AI provider key in <code>.env</code> for conversational answers.</Notice>}

        <div className="mt-5 flex-1 space-y-4">
          {messages.length === 0 && (
            <div>
              <p className="mb-2 text-sm font-medium text-ink-2">Try asking</p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => <button key={s} className="chip text-left" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[85%] rounded-2xl px-4 py-3 text-[16px]', m.role === 'user' ? 'rounded-br-md bg-ink text-white' : 'rounded-bl-md border border-stone bg-white')}>
                {m.role === 'assistant' ? <MiniMarkdown text={m.content} /> : m.content}
                {m.actions && m.actions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.actions.map((a) => a.href.startsWith('http')
                      ? <a key={a.href} href={a.href} target="_blank" rel="noreferrer" className="btn-outline btn-sm">{a.label}</a>
                      : <Link key={a.href} to={a.href} className="btn-outline btn-sm">{a.label}</Link>)}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="flex gap-1 px-2 text-muted" aria-label="Yatra AI is typing"><span className="animate-bounce">•</span><span className="animate-bounce [animation-delay:120ms]">•</span><span className="animate-bounce [animation-delay:240ms]">•</span></div>}
          <div ref={endRef} />
        </div>

        <form className="sticky bottom-20 mt-6 flex gap-2 rounded-2xl border border-stone bg-white p-2 md:bottom-4" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <input className="flex-1 bg-transparent px-3 py-2 outline-none" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Yatra AI…" aria-label="Your question" maxLength={1500} />
          <button className="btn-primary" disabled={busy || !input.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
        </form>
        <p className="mt-2 text-xs text-muted">Yatra AI can make mistakes and cannot contact emergency services. In an emergency dial 112.</p>
      </section>
    </div>
  );
}
