import React, { useState, type FormEvent } from 'react';
import { ConsultingAdmin } from './consulting-admin';
import { adminAuth, passwordError, takeRecoveryToken } from './admin-auth';

type Lead = { id: string; name: string; email: string; message: string };
type Recovery = { token: string; invalid: boolean };
export function Admin({ recovery: initialRecovery = { token: '', invalid: false } }: { recovery?: Recovery }) {
  const [token, setToken] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [recovery, setRecovery] = useState(initialRecovery.token);
  const [mode, setMode] = useState<'login' | 'request' | 'verify' | 'password'>(initialRecovery.token ? 'verify' : initialRecovery.invalid ? 'request' : 'login');
  const [error, setError] = useState(initialRecovery.invalid ? 'This recovery link is invalid or expired. Request a new link.' : '');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifiedRecovery, setVerifiedRecovery] = useState(false);
  function show(next: typeof mode) { setError(''); setNotice(''); setMode(next); }
  async function authorize(accessToken: string) {
    const response = await fetch('/api/consulting/integrator-leads', { headers: { Authorization: `Bearer ${accessToken}` } });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Administrator access required.');
    return result.leads as Lead[];
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(''); setNotice(''); setBusy(true);
    try {
      if (mode === 'request') {
        const response = await fetch('/api/consulting/admin/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: String(data.get('email')).trim() }) });
        const result = await response.json();
        if (!response.ok) throw Error(result.error || 'Could not request a reset. Please try again.');
        setNotice(result.message); form.reset();
      } else {
        const client = await adminAuth();
        if (mode === 'login') {
          const { data: session, error } = await client.auth.signInWithPassword({ email: String(data.get('email')).trim(), password: String(data.get('password')) });
          if (error || !session.session) throw Error('Sign-in failed. Check your email and password, or request a reset.');
          try { setLeads(await authorize(session.session.access_token)); setToken(session.session.access_token); }
          catch (error) { await client.auth.signOut({ scope: 'local' }); throw error; }
          form.reset();
        } else if (mode === 'verify') {
          // Consume the single-use token only after an explicit click, not on email-link GET.
          const { data: session, error } = await client.auth.verifyOtp({ token_hash: recovery, type: 'recovery' });
          setRecovery('');
          if (error || !session.session) { setMode('request'); throw Error('This recovery link is invalid, expired or already used. Request a new link.'); }
          try { await authorize(session.session.access_token); }
          catch (error) { await client.auth.signOut({ scope: 'local' }); setMode('login'); throw error; }
          setVerifiedRecovery(true); setMode('password');
        } else if (mode === 'password') {
          const password = String(data.get('password'));
          const invalid = passwordError(password, String(data.get('confirmation')));
          if (invalid) throw Error(invalid);
          const { error } = await client.auth.updateUser({ password });
          if (error) throw Error(error.message);
          form.reset();
          // Revoke refresh sessions and clear in-memory credentials after the change.
          await client.auth.signOut();
          setToken(''); setLeads([]); setVerifiedRecovery(false); setMode('login');
          setNotice('Your password has been changed. Sign in with your new password.');
        }
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'The request failed. Please try again.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true);
    try { await (await adminAuth()).auth.signOut({ scope: 'local' }); }
    finally { setToken(''); setLeads([]); setVerifiedRecovery(false); setBusy(false); show('login'); }
  }
  if (token && mode === 'login') return <>
    <div className="admin-auth-actions"><button className="button" disabled={busy} onClick={signOut}>Sign out</button><button className="subtle-button" onClick={() => show('password')}>Change password</button></div>
    <ConsultingAdmin token={token}/>
    <section><h2>Project leads</h2>{leads.length === 0 ? <p>No project leads.</p> : leads.map(lead => <article className="form-panel" key={lead.id}><h3>{lead.name}</h3><p>{lead.email}</p><pre>{lead.message}</pre></article>)}</section>
  </>;
  const titles = { login: 'Private lead dashboard', request: 'Set or reset your password', verify: 'Choose a new password', password: 'Change your password' };
  return <form className="form-panel admin-auth" onSubmit={submit} aria-busy={busy}>
    <h2>{titles[mode]}</h2>
    {mode === 'request' && <p>Enter your administrator email to receive a secure, single-use password reset link.</p>}
    {(mode === 'login' || mode === 'request') && <label>Email<input name="email" type="email" autoComplete="username" required disabled={busy}/></label>}
    {mode === 'verify' && <p>Continue to choose your new password. This link can only be used once.</p>}
    {(mode === 'login' || mode === 'password') && <label>{mode === 'password' ? 'New password' : 'Password'}<input name="password" type="password" autoComplete={mode === 'password' ? 'new-password' : 'current-password'} minLength={mode === 'password' ? 12 : undefined} required disabled={busy}/></label>}
    {mode === 'password' && <><p id="password-help">Use at least 12 characters. A unique password or passphrase is recommended.</p><label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" aria-describedby="password-help" minLength={12} required disabled={busy}/></label></>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="admin-auth-actions">
      <button className="button" disabled={busy}>{busy ? 'Please wait…' : { login: 'Sign in', request: 'Email reset link', verify: 'Continue', password: 'Save new password' }[mode]}</button>
      {mode === 'login' ? <button className="subtle-button" type="button" disabled={busy} onClick={() => show('request')}>Forgot / set password</button>
        : <button className="subtle-button" type="button" disabled={busy} onClick={() => verifiedRecovery ? signOut() : show('login')}>{token && !verifiedRecovery ? 'Back to dashboard' : 'Back to sign in'}</button>}
    </div>
  </form>;
}

export function adminRecovery() { return takeRecoveryToken(window.location, window.history); }
