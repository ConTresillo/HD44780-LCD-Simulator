import { useCallback, useEffect, useState } from 'react';
import { api, type Interaction, type Outcome, type Person, type Role, type Totals } from '../api';
import { useSession } from '../state/app-state';
import { ModelTest } from './ModelTest';

const OUTCOMES: Record<Outcome, string> = { answered: 'Answered', 'blocked-input': 'Question blocked', 'blocked-output': 'Reply held back', failed: 'Failed' };
const ROLES: [Role, string][] = [['member', 'Signed in'], ['verified', 'Verified'], ['admin', 'Admin'], ['blocked', 'Blocked']];

export default function AdminPage() {
  const { me, offline } = useSession();
  if (offline) return <p className="page-note">The server is not reachable. <a href="/admin">Try again</a></p>;
  if (!me) return <p className="page-note">Loading…</p>;
  if (!me.isAdmin) return <p className="page-note">This page is for admins. <a href="/">Go to the simulator</a> and sign in with an admin account.</p>;
  return (
    <div className="admin">
      <header className="admin-head"><h1 className="neon-title">Assistant activity</h1><a href="/">Back to the simulator</a></header>
      <Summary />
      <ModelTest />
      <Questions />
      <People />
    </div>
  );
}

function useLoad<T>(load: () => Promise<T>): { data: T | null; error: string; reload(): void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => { load().then((d) => { setData(d); setError(''); }, (e: Error) => setError(e.message)); }, [load]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

/** 9,999 in full, 12.3K and 1.2M above that, so the table fits a phone. */
const short = (n: number) => n.toLocaleString(undefined, n < 10_000 ? {} : { notation: 'compact', maximumFractionDigits: 1 });

function Summary() {
  const { data, error } = useLoad(api.admin.summary);
  if (error) return <p className="error" role="alert">{error}</p>;
  const names: [keyof Totals, string][] = [['questions', 'Questions'], ['people', 'People'], ['blocked', 'Blocked'], ['failed', 'Failed'], ['tokens', 'Tokens']];
  return (
    <table className="summary">
      <thead><tr><td />{names.map(([k, n]) => <th key={k} scope="col">{n}</th>)}</tr></thead>
      <tbody>
        {(['today', 'week'] as const).map((span) => (
          <tr key={span}><th scope="row">{span === 'today' ? 'Today (UTC)' : 'Last 7 days'}</th>{names.map(([k]) => <td key={k}>{data ? short(data[span][k]) : '–'}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

function Questions() {
  const [outcome, setOutcome] = useState('');
  const [text, setText] = useState('');
  const [items, setItems] = useState<Interaction[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (before?: number, stale?: () => boolean) => {
    try {
      const page = await api.admin.interactions({ ...(outcome && { outcome }), ...(text && { text }), ...(before && { before: String(before) }) });
      if (stale?.()) return;
      setItems((old) => (before ? [...old, ...page] : page));
      setMore(page.length === 50);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, [outcome, text]);

  useEffect(() => {
    let gone = false;
    const timer = setTimeout(() => void load(undefined, () => gone), 250);
    return () => { gone = true; clearTimeout(timer); };
  }, [load]);

  return (
    <section>
      <h2 className="label ruled">Questions</h2>
      <div className="filters">
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search text or email" aria-label="Search" maxLength={100} />
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome">
          <option value="">All outcomes</option>
          {Object.entries(OUTCOMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {items.length === 0 && !error && <p>No questions match.</p>}
      <ul className="questions">
        {items.map((q) => (
          <li key={q.id}>
            <details>
              <summary>
                <span className="question">{q.prompt}</span>
                <span className="note">{q.email ?? 'Guest'} · {new Date(q.createdAt).toLocaleString()}</span>
                <span className="outcome" data-outcome={q.outcome}>{OUTCOMES[q.outcome]}</span>
              </summary>
              <p>{q.reply}</p>
              {q.reason && <p className="note">Reason: {q.reason}</p>}
              {q.tools.length > 0 && <ul className="tool-calls">{q.tools.map((t, i) => <li key={i}><code>{t.name}({t.arguments})</code>{t.failed && ' failed'}</li>)}</ul>}
              <p className="note">{(q.millis / 1000).toFixed(1)} s · {q.tokens} tokens · {q.subject}</p>
            </details>
          </li>
        ))}
      </ul>
      {more && <button className="key" onClick={() => void load(items.at(-1)!.id)}>Show older</button>}
    </section>
  );
}

function People() {
  const { data, error, reload } = useLoad(api.admin.users);
  const [failed, setFailed] = useState('');
  const change = async (person: Person, role: Role) => {
    try { await api.admin.setRole(person.id, role); setFailed(''); } catch (e) { setFailed((e as Error).message); }
    reload();
  };
  return (
    <section>
      <h2 className="label ruled">People</h2>
      {(error || failed) && <p className="error" role="alert">{error || failed}</p>}
      {data?.length === 0 && <p>Nobody has signed in yet.</p>}
      <ul className="people">
        {data?.map((p) => (
          <li key={p.id}>
            <div><strong>{p.name}</strong><p className="note">{p.email || 'No email'} · {p.provider} · {p.today} today</p></div>
            <select value={p.role} aria-label={`Role of ${p.name}`} onChange={(e) => void change(p, e.target.value as Role)}>
              {ROLES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}
