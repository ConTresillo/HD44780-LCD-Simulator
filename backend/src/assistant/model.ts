import { setTimeout as startTimer } from 'node:timers';
import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import { readStream, type Live } from './streamed.js';

/**
 * What else a provider attached, such as a model's thoughts. It goes back untouched, because
 * some models refuse to continue without it, but only to the model it came from.
 */
export interface Extra { from: string; message: Record<string, unknown>; calls: Record<string, unknown>[] }
export interface ToolCall { id: string; name: string; arguments: string }
export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[]; extra?: Extra }
  | { role: 'tool'; toolCallId: string; content: string };
export interface ToolSpec { name: string; description: string; parameters: unknown }
export interface Completion { content: string; toolCalls: ToolCall[]; tokens: number; extra?: Extra }

/** Anything that can hold a conversation and ask for tools. */
export interface ChatModel {
  readonly practice: boolean;
  /** With `wrapUp` the model must answer in words. It still sees the tools, because providers check past calls against them. */
  complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal, wrapUp?: boolean, live?: Live): Promise<Completion>;
}

/** A model's thoughts, under the names providers use. After a tool call it needs them back to carry on. */
const thoughts = { reasoning_details: z.unknown().optional(), reasoning_content: z.unknown().optional() };

/** Some providers answer 200 and put the error inside, on the reply or on the choice. */
const Failure = z.object({ error: z.object({ message: z.string(), code: z.union([z.string(), z.number()]).nullish() }) });

const Reply = z.object({
  choices: z.array(z.object({
    message: z.object({
      ...thoughts,
      content: z.string().nullish(),
      tool_calls: z.array(z.object({
        id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }), extra_content: z.unknown().optional(),
      })).nullish(),
    }),
  })).min(1),
  usage: z.object({ total_tokens: z.number() }).nullish(),
});

/** A problem with this model right now, where another one may well answer. A wrong key is not. */
class Unavailable extends Error {}
const PASSING = (status: number) => status === 404 || status === 408 || status === 429 || status >= 500;
const RETRY_MS = 2000;
/** How long a model may stay silent when another is waiting to stand in. */
const PATIENCE_MS = 8_000;
/** The error's name once a model has begun. That work may be billed, so it must not look like a free failure. */
export const UNFINISHED = 'UnfinishedAnswer';
/** A model that was busy or stalled goes to the back of the queue for this long. */
const REST_MS = 60_000;

/**
 * Works with OpenRouter and anything else that speaks this format: OpenAI, Gemini,
 * DeepSeek, Groq, Ollama. It sends only what they all take, so no temperature.
 */
export class OpenAiCompatibleModel implements ChatModel {
  readonly practice = false;
  private readonly resting = new Map<string, number>();

  /** `fallbacks` are asked in turn when the model is busy or gone. Alone, a model gets a second chance instead. */
  constructor(private readonly options: { apiKey: string; baseUrl: string; model: string; fallbacks: readonly string[]; patience?: number }) {}

  async complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal, wrapUp = false, live?: Live): Promise<Completion> {
    const names = [this.options.model, ...this.options.fallbacks];
    // Whoever started a question should finish it.
    const last = messages.findLast((m) => m.role === 'assistant' && m.extra);
    const starter = last?.role === 'assistant' ? last.extra!.from : undefined;
    const rank = (name: string) => ((this.resting.get(name) ?? 0) > Date.now() ? 2 : name === starter ? 0 : 1);
    const order = names.length > 1 ? [...names].sort((a, b) => rank(a) - rank(b)) : [names[0]!, names[0]!];
    let begun = false;
    for (const [i, name] of order.entries()) {
      const silence = new AbortController();
      const timer = names.length > 1 && i < order.length - 1
        ? startTimer(() => silence.abort(new DOMException('The model went silent.', 'TimeoutError')), this.options.patience ?? PATIENCE_MS) : undefined;
      try {
        return await this.ask(name, messages, tools, AbortSignal.any([signal, silence.signal]), wrapUp, live, () => { begun = true; timer?.refresh(); });
      } catch (caught) {
        const timedOut = (caught as Error).name === 'TimeoutError' && !signal.aborted;
        const error = timedOut ? new Unavailable('took too long') : caught as Error;
        begun ||= timedOut;
        live?.restart();
        if (error instanceof Unavailable) this.resting.set(name, Date.now() + REST_MS);
        if (!(error instanceof Unavailable) || i === order.length - 1) {
          throw begun ? Object.assign(new Error(error.message), { name: UNFINISHED }) : error;
        }
        console.warn(`[assistant] ${name}: ${error.message.slice(0, 120)}`);
        if (order[i + 1] === name) await setTimeout(RETRY_MS, undefined, { signal });
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('No model to ask.');
  }

  private async ask(model: string, messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal, wrapUp: boolean, live: Live | undefined, heard: () => void): Promise<Completion> {
    const { apiKey, baseUrl } = this.options;
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model,
        stream: true,
        stream_options: { include_usage: true },
        // Thinking counts towards this too, so it leaves room for both.
        max_completion_tokens: 4000,
        messages: messages.map((m) => toWire(m, model)),
        ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })), tool_choice: wrapUp ? 'none' : 'auto' } : {}),
      }),
    });
    if (!response.ok) {
      const problem = `Model returned ${response.status}: ${(await response.text()).slice(0, 300)}`;
      throw PASSING(response.status) ? new Unavailable(problem) : new Error(problem);
    }
    // A provider that cannot stream answers in one piece.
    const streams = response.headers.get('content-type')?.includes('text/event-stream');
    const body = await (streams ? readStream(response.body!, live, heard) : response.json()) as { choices?: unknown[] };
    const failure = [body, body.choices?.[0]].map((part) => Failure.safeParse(part)).find((r) => r.success);
    if (failure?.success) throw new Unavailable(`Model returned an error: ${failure.data.error.message.slice(0, 300)}`);
    const { choices, usage } = Reply.parse(body);
    const { content, tool_calls, ...message } = choices[0]!.message;
    const calls = (tool_calls ?? []).map(({ id: _id, function: _function, ...rest }) => rest);
    return {
      content: content ?? '',
      toolCalls: (tool_calls ?? []).map(({ id, function: f }) => ({ id, name: f.name, arguments: f.arguments })),
      // The limits need a number, so without one it is guessed: about four letters to a token.
      tokens: usage?.total_tokens ?? Math.ceil((JSON.stringify(messages).length + JSON.stringify(choices).length) / 4),
      extra: { from: model, message, calls },
    };
  }
}

function toWire(message: Message, model: string) {
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  if (message.role === 'assistant' && message.toolCalls?.length) {
    const own = message.extra?.from === model ? message.extra : undefined;
    return {
      ...own?.message, role: 'assistant', content: message.content,
      tool_calls: message.toolCalls.map((c, i) => ({ ...own?.calls[i], id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
    };
  }
  return { role: message.role, content: message.content };
}
