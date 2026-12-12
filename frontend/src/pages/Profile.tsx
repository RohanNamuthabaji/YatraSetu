import { useState } from 'react';
import { usePhraseLanguages } from '../components/Phrase';
import { Field, Notice, PageHeader, useToast } from '../components/ui';
import { api, tokenStore } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/utils';

export const TRAVEL_TYPES: [string, string][] = [['SOLO', 'Solo'], ['FRIENDS', 'Friends'], ['FAMILY', 'Family'], ['CHILDREN', 'With children'], ['ELDERLY', 'With elderly'], ['WHEELCHAIR', 'Wheelchair user'], ['INTERNATIONAL', 'International tourist']];

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const langs = usePhraseLanguages();
  const [f, setF] = useState({
    fullName: user!.full_name, phone: user!.phone ?? '', homeCountry: user!.home_country ?? '', travelTypes: user!.travel_types,
    dietary: user!.dietary ?? '', phraseLanguage: user!.phrase_language, notifyEmail: user!.notify_email,
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [err, setErr] = useState('');
  const [pwErr, setPwErr] = useState('');

  return (
    <div className="max-w-3xl">
      <PageHeader title="Profile and preferences" intro="Your travel type personalises temple suggestions, itineraries and rest breaks." />
      <form className="panel grid gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        try {
          const r = await api('/auth/me', { method: 'PATCH', body: { ...f, phone: f.phone || null, homeCountry: f.homeCountry || null, dietary: f.dietary || null } });
          setUser(r.user);
          toast('Preferences saved');
        } catch (ex) { setErr((ex as Error).message); }
      }}>
        <Field label="Full name"><input className="field" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required /></Field>
        <Field label="Email"><input className="field bg-surface" value={user!.email} disabled /></Field>
        <Field label="Phone"><input className="field" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field>
        <Field label="Home country"><input className="field" value={f.homeCountry} onChange={(e) => setF({ ...f, homeCountry: e.target.value })} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="label">How do you usually travel?</legend>
          <div className="flex flex-wrap gap-2">
            {TRAVEL_TYPES.map(([k, l]) => {
              const on = f.travelTypes.includes(k);
              return <button type="button" key={k} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setF({ ...f, travelTypes: on ? f.travelTypes.filter((x) => x !== k) : [...f.travelTypes, k] })}>{l}</button>;
            })}
          </div>
          <p className="mt-1 text-sm text-muted">Used to pre-fill the planner (pace, rest breaks, accessibility) and to suggest suitable temples.</p>
        </fieldset>
        <Field label="Dietary preference"><select className="field" value={f.dietary} onChange={(e) => setF({ ...f, dietary: e.target.value })}><option value="">No preference</option><option>Vegetarian</option><option>Vegan</option><option>No onion and garlic (Jain / satvik)</option><option>Nut allergy</option></select></Field>
        <Field label="Default phrase language"><select className="field" value={f.phraseLanguage} onChange={(e) => setF({ ...f, phraseLanguage: e.target.value })}>{langs.filter((l) => l.has_phrasebook).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></Field>
        <label className="flex items-center gap-2 text-[15px] sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-[#1b2340]" checked={f.notifyEmail} onChange={(e) => setF({ ...f, notifyEmail: e.target.checked })} /> Also email me notifications (festival reminders, case updates)</label>
        {err && <Notice tone="danger" className="sm:col-span-2">{err}</Notice>}
        <button className="btn-ink sm:col-span-2">Save preferences</button>
      </form>

      <form className="panel mt-6 grid gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setPwErr('');
        try {
          const r = await api('/auth/change-password', { body: pw });
          tokenStore.set(r.token);
          setPw({ currentPassword: '', newPassword: '' });
          toast('Password changed. Other devices have been signed out.');
        } catch (ex) { setPwErr((ex as Error).message); }
      }}>
        <h2 className="text-xl sm:col-span-2">Change password</h2>
        <Field label="Current password"><input type="password" className="field" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required /></Field>
        <Field label="New password" hint="At least 8 characters with a letter and a number" error={pwErr}><input type="password" className="field" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required minLength={8} /></Field>
        <button className="btn-outline sm:col-span-2">Change password</button>
      </form>
    </div>
  );
}
