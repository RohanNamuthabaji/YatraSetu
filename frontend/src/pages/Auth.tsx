import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TempleArt } from '../components/TempleArt';
import { Field, Notice } from '../components/ui';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/utils';
import { TRAVEL_TYPES } from './Profile';

const DEMO = [
  ['Pilgrim', 'pilgrim@yatrasetu.dev', 'Pilgrim@123'],
  ['Temple admin', 'templeadmin@yatrasetu.dev', 'TempleAdmin@123'],
  ['Super admin', 'superadmin@yatrasetu.dev', 'SuperAdmin@123'],
];

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const next = sp.get('next')?.startsWith('/') ? sp.get('next')! : null;
  const [f, setF] = useState({ fullName: '', email: '', password: '', homeCountry: '', travelTypes: [] as string[] });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const u = mode === 'login' ? await login(f.email, f.password) : await register({ ...f, homeCountry: f.homeCountry || undefined });
      nav(next ?? (u.role === 'SUPER_ADMIN' ? '/super-admin' : u.role === 'TEMPLE_ADMIN' ? '/admin' : '/my-yatra'), { replace: true });
    } catch (ex) { setErr((ex as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="grid items-start gap-10 py-4 md:grid-cols-2">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-3xl md:text-4xl">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="mt-1 text-muted">{mode === 'login' ? 'Log in to see your saved temples, plans and cases.' : 'Save temples, plan trips, file lost & found reports and keep your AI history.'}</p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          {mode === 'register' && <Field label="Full name"><input className="field" required minLength={2} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} autoComplete="name" /></Field>}
          <Field label="Email"><input type="email" className="field" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 8 characters, with a letter and a number' : undefined}>
            <input type="password" className="field" required minLength={mode === 'register' ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {mode === 'register' && (
            <>
              <Field label="Home country (optional)"><input className="field" value={f.homeCountry} onChange={(e) => setF({ ...f, homeCountry: e.target.value })} autoComplete="country-name" /></Field>
              <fieldset>
                <legend className="label">How are you travelling? (optional)</legend>
                <div className="flex flex-wrap gap-1.5">
                  {TRAVEL_TYPES.map(([k, l]) => { const on = f.travelTypes.includes(k); return <button type="button" key={k} aria-pressed={on} className={cx('chip text-sm', on && 'chip-on')} onClick={() => setF({ ...f, travelTypes: on ? f.travelTypes.filter((x) => x !== k) : [...f.travelTypes, k] })}>{l}</button>; })}
                </div>
              </fieldset>
            </>
          )}
          {err && <Notice tone="danger">{err}</Notice>}
          <button className="btn-ink w-full py-3" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
        <p className="mt-4 text-[15px] text-muted">
          {mode === 'login' ? <>New here? <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-medium text-ink underline">Create an account</Link></> : <>Already have an account? <Link to="/login" className="font-medium text-ink underline">Log in</Link></>}
        </p>
        {mode === 'login' && import.meta.env.DEV && (
          <div className="mt-8 rounded-xl border border-dashed border-stone p-4">
            <p className="text-sm font-medium">Development accounts (seeded demo data)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DEMO.map(([label, email, password]) => <button key={email} type="button" className="chip text-sm" onClick={() => setF({ ...f, email, password })}>{label}</button>)}
            </div>
          </div>
        )}
      </div>
      <TempleArt style="south" seed={0} className="hidden aspect-[4/3] w-full rounded-2xl md:block" />
    </div>
  );
}
