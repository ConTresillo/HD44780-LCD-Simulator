import { z } from 'zod';

/** `extra` is whatever else the provider attached. It goes back untouched; some models refuse to continue without it. */
export interface ToolCall { id: string; name: string; arguments: string; extra?: Record<string, unknown> }
export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[]; extra?: Record<string, unknown> }
  | { role: 'tool'; toolCallId: string; content: string };
export interface ToolSpec { name: string; description: string; parameters: unknown }
export interface Completion { content: string; toolCalls: ToolCall[]; tokens: number; extra?: Record<string, unknown> }

/** Anything that can hold a conversation and ask for tools. */
export interface ChatModel {
  readonly practice: boolean;
  /** With `wrapUp` the model must answer in words. It still sees the tools, because providers check past calls against them. */
  complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal, wrapUp?: boolean): Promise<Completion>;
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

/**
 * Works with OpenRouter and anything else that speaks this format: OpenAI, Gemini,
 * DeepSeek, Groq, Ollama. It sends only what they all take, so no temperature.
 */
export class OpenAiCompatibleModel implements ChatModel {
  readonly practice = false;
  constructor(private readonly options: { apiKey: string; baseUrl: string; model: string }) {}

  async complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal, wrapUp = false): Promise<Completion> {
    const { apiKey, baseUrl, model } = this.options;
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model,
        // Thinking counts towards this too, so it leaves room for both.
        max_completion_tokens: 4000,
        messages: messages.map(toWire),
        ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })), tool_choice: wrapUp ? 'none' : 'auto' } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Model returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const body = await response.json() as { choices?: unknown[] };
    const failure = [body, body.choices?.[0]].map((part) => Failure.safeParse(part)).find((r) => r.success);
    if (failure?.success) throw new Error(`Model returned an error: ${failure.data.error.message.slice(0, 300)}`);
    const { choices, usage } = Reply.parse(body);
    const { content, tool_calls, ...extra } = choices[0]!.message;
    return {
      content: content ?? '',
      toolCalls: (tool_calls ?? []).map(({ id, function: f, ...rest }) => ({ id, name: f.name, arguments: f.arguments, extra: rest })),
      tokens: usage?.total_tokens ?? 0,
      extra,
    };
  }
}

function toWire(message: Message) {
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      ...message.extra, role: 'assistant', content: message.content,
      tool_calls: message.toolCalls.map((c) => ({ ...c.extra, id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
    };
  }
  return { role: message.role, content: message.content };
}
