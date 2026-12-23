import { z } from 'zod';

export interface ToolCall { id: string; name: string; arguments: string }
export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };
export interface ToolSpec { name: string; description: string; parameters: unknown }
export interface Completion { content: string; toolCalls: ToolCall[]; tokens: number }

/** Anything that can hold a conversation and ask for tools. */
export interface ChatModel {
  readonly practice: boolean;
  complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal): Promise<Completion>;
}

const Reply = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.string().nullish(),
      tool_calls: z.array(z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })).nullish(),
    }),
  })).min(1),
  usage: z.object({ total_tokens: z.number() }).nullish(),
});

/** Works with Groq, OpenAI, OpenRouter, Ollama and anything else that speaks this format. */
export class OpenAiCompatibleModel implements ChatModel {
  readonly practice = false;
  constructor(private readonly options: { apiKey: string; baseUrl: string; model: string }) {}

  async complete(messages: readonly Message[], tools: readonly ToolSpec[], signal: AbortSignal): Promise<Completion> {
    const response = await fetch(`${this.options.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { Authorization: `Bearer ${this.options.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.options.model,
        temperature: 0.2,
        max_completion_tokens: 1500,
        messages: messages.map(toWire),
        ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })), tool_choice: 'auto' } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Model returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const { choices, usage } = Reply.parse(await response.json());
    const { content, tool_calls } = choices[0]!.message;
    return {
      content: content ?? '',
      toolCalls: (tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments })),
      tokens: usage?.total_tokens ?? 0,
    };
  }
}

function toWire(message: Message) {
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      role: 'assistant', content: message.content,
      tool_calls: message.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
    };
  }
  return { role: message.role, content: message.content };
}
