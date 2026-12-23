import { useEffect, useState, type FormEvent } from 'react';
import { api, type AiInUse, type ModelCheck } from '../api';

/** Lets an admin try a model for real, then switch the site to it. */
export function ModelTest() {
  const [current, setCurrent] = useState<AiInUse | null>(null);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState<'test' | 'switch' | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<(ModelCheck & { model: string }) | null>(null);
  useEffect(() => { api.admin.ai().then(setCurrent, (e: Error) => setError(e.message)); }, []);

  const run = async (event: FormEvent) => {
    event.preventDefault();
    const name = model.trim() || current!.model;
    setBusy('test'); setError(''); setResult(null);
    try { setResult({ ...await api.admin.checkAi(name), model: name }); } catch (e) { setError((e as Error).message); }
    setBusy(null);
  };
  const use = async (name: string) => {
    setBusy('switch'); setError('');
    try { setCurrent(await api.admin.useAi(name)); setModel(''); setResult(null); } catch (e) { setError((e as Error).message); }
    setBusy(null);
  };
  const typed = model.trim();

  return (
    <section>
      <h2 className="label ruled">AI model</h2>
      {current && !current.enabled ? <p>No AI is set up yet. Set LLM_API_KEY on the server.</p> : (
        <>
          {current && <p>In use: <strong className="model-name">{current.model}</strong>{current.model !== current.usual && <> <button className="link" disabled={!!busy} onClick={() => void use(current.usual)}>Go back to {current.usual}</button></>}</p>}
          <p className="note">Test asks the model to write HELLO on line 2 of a spare LCD. Visitors do not see it. It makes real requests with your key.</p>
          <form className="model-test" onSubmit={(e) => void run(e)}>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="anthropic/claude-haiku-5.5" aria-label="Model name, or empty for the one in use" maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <button className="primary" disabled={!!busy || !current}>{busy === 'test' ? 'Testing…' : 'Test'}</button>
            <button type="button" className="key" disabled={!!busy || !typed || typed === current?.model} onClick={() => void use(typed)}>{busy === 'switch' ? 'Switching…' : 'Use this model'}</button>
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
          </div>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
