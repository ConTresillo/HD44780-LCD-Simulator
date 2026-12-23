import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useSession } from '../state/app-state';
import { Dialog } from './Dialog';
import { QuotaMeter } from './QuotaMeter';

const ROLE_NAMES = { guest: 'Guest', member: 'Signed in', verified: 'Verified', admin: 'Admin', blocked: 'Blocked' } as const;
const failedSignIn = new URLSearchParams(location.search).get('signin') === 'failed';

export function AccountDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const { me, refresh } = useSession();
  const [error, setError] = useState(failedSignIn ? 'Sign-in did not finish. Please try again.' : '');
  const run = async (work: () => Promise<unknown>) => {
    try { await work(); await refresh(); setError(''); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={me?.signedIn ? me.name ?? 'Account' : 'Sign in'}>
      {error && <p className="error" role="alert">{error}</p>}
      {!me ? <p>The server is not reachable, so accounts and the assistant are off. The simulator and guide still work.</p> : (
        <>
          {me.signedIn && <p className="note">{me.email} · {ROLE_NAMES[me.role]}</p>}
          {me.signedIn ? (
            <div className="stack">
              {me.isAdmin && <a className="key" href="/admin">Open admin page</a>}
              <button className="key" onClick={() => void run(api.signOut)}>Sign out</button>
            </div>
          ) : (
            <div className="stack">
              {me.emailCodes && <EmailSignIn onDone={refresh} />}
              {me.providers.map((p) => <a key={p.id} className="key" href={`/api/auth/${p.id}/start`}>Continue with {p.label}</a>)}
              {me.providers.length === 0 && !me.emailCodes && !me.devLogin && <p className="note">Sign-in is not set up on this server.</p>}
              {me.devLogin && <DevSignIn onSubmit={(email, verified) => void run(() => api.devSignIn(email, verified))} />}
            </div>
          )}
          <QuotaMeter />
          <table className="limits">
            <caption>Questions per day</caption>
            <tbody>
              {(['guest', 'member', 'verified'] as const).map((role) => (
                <tr key={role} aria-current={me.role === role}>
                  <th scope="row">{{ guest: 'Guest', member: 'Signed in', verified: 'Verified email' }[role]}</th><td>{me.roleLimits[role]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Dialog>
  );
}

/** Two small steps: your email, then the code that arrives there. No password to make up or forget. */
function EmailSignIn({ onDone }: { onDone(): Promise<unknown> }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setWaiting(true);
    setError('');
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setWaiting(false); }
  };
  const send = () => run(async () => { await api.sendCode(email); setSent(true); setCode(''); });
  const check = (value: string) => run(async () => { await api.signInWithCode(email, value); await onDone(); });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void (sent ? check(code) : send()); }}>
      {!sent ? <>
        <label className="field">Email
          <input type="email" required autoFocus autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button className="primary" disabled={waiting}>{waiting ? 'Sending…' : 'Email me a code'}</button>
      </> : <>
        <p>We sent a code to <b>{email}</b>. It can take a minute, and may land in spam.</p>
        <label className="field">Code
          <input className="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]*" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </label>
        <button className="primary" disabled={waiting || code.length < 4}>{waiting ? 'Checking…' : 'Sign in'}</button>
        <p className="row"><button type="button" className="link" disabled={waiting} onClick={() => void send()}>Send a new code</button><button type="button" className="link quiet" onClick={() => { setSent(false); setError(''); }}>Use another email</button></p>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function DevSignIn({ onSubmit }: { onSubmit(email: string, verified: boolean): void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit(String(form.get('email')), form.has('verified'));
  };
  return (
    <form className="dev-sign-in stack" onSubmit={submit}>
      <p className="note">Test sign-in. It exists only on this computer and is never available on a live site.</p>
      <input name="email" type="email" required placeholder="you@example.com" aria-label="Email" autoComplete="off" />
      <label className="choice"><input type="checkbox" name="verified" defaultChecked />Email is verified</label>
      <button className="key">Test sign-in</button>
    </form>
  );
}
