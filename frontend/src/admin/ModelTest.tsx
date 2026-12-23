import { useEffect, useState, type FormEvent } from 'react';
import { api, type ModelCheck } from '../api';

/** Lets an admin try a model for real before putting its name in LLM_MODEL. */
export function ModelTest() {
  const [current, setCurrent] = useState<{ model: string; enabled: boolean } | null>(null);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<(ModelCheck & { model: string }) | null>(null);
  useEffect(() => { api.admin.ai().then(setCurrent, (e: Error) => setError(e.message)); }, []);

  const run = async (event: FormEvent) => {
    event.preventDefault();
    const name = model.trim() || current!.model;
    setBusy(true); setError(''); setResult(null);
    try { setResult({ ...await api.admin.checkAi(name), model: name }); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <section>
      <h2 className="label ruled">Test the AI</h2>
      {current && !current.enabled ? <p>No AI is set up yet. Set LLM_API_KEY on the server.</p> : (
        <>
          <p className="note">Asks the model to write HELLO on line 2 of a spare LCD. Visitors do not see it. It makes real requests with your key.</p>
          <form className="model-test" onSubmit={(e) => void run(e)}>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={current?.model ?? ''} aria-label="Model name, or empty for the one in use" maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <button className="primary" disabled={busy || !current}>{busy ? 'Testing…' : 'Test'}</button>
          </form>
        </>
      )}
      <div role="status">
        {result && (
          <div className="model-result" data-works={result.works}>
            <p><strong>{result.verdict}</strong></p>
            <p className="note">{result.model} · {(result.millis / 1000).toFixed(1)} s · {result.tokens.toLocaleString()} tokens{result.tools.length > 0 && ` · used ${result.tools.join(', ')}`}</p>
            {!result.detail && <pre aria-label="What the LCD shows">{result.screen.join('\n')}</pre>}
            {result.reply && <p>{result.reply}</p>}
            {result.detail && <p className="note">The provider said: {result.detail}</p>}
            {result.works && current && result.model !== current.model && <p className="note">To use it on the site, set LLM_MODEL to this name on the server.</p>}
          </div>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
