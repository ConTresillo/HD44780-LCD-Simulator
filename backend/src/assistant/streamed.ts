import { EventReader } from '@lcd/core';

/** What a caller may want to know while an answer is still being written. */
export interface Live {
  text(delta: string): Promise<void>;
  /** The model has named a tool and is now writing what to give it. */
  tool(name: string): void;
  /** Forget the words so far. Another model starts again from the beginning. */
  restart(): void;
}

type Dict = Record<string, unknown>;
interface CallPart extends Dict { index?: number; id?: string; function?: { name?: string; arguments?: string } }
interface Chunk {
  error?: unknown;
  usage?: unknown;
  choices?: { error?: unknown; finish_reason?: string | null; delta?: Dict & { content?: string | null; tool_calls?: CallPart[] | null; reasoning_details?: Dict[]; reasoning_content?: string } }[];
}

/**
 * Reads a streamed reply and returns it in the shape of an unstreamed one, so
 * everything after this treats both alike. `heard` is called whenever the model says or thinks something.
 */
export async function readStream(body: ReadableStream<Uint8Array>, live: Live | undefined, heard: () => void): Promise<unknown> {
  const message: { content: string; reasoning_details?: Dict[]; reasoning_content?: string; tool_calls: (Dict & { id: string; function: { name: string; arguments: string } })[] } = { content: '', tool_calls: [] };
  const indexes: (number | undefined)[] = [];
  let usage: unknown;
  let finished = false;
  const reader = new EventReader();
  const decoder = new TextDecoder();
  for await (const bytes of body) {
    for (const data of reader.push(decoder.decode(bytes, { stream: true }))) {
      if (data === '[DONE]') { finished = true; continue; }
      const chunk = JSON.parse(data) as Chunk;
      const choice = chunk.choices?.[0];
      if (chunk.error || choice?.error) return chunk;
      usage = chunk.usage ?? usage;
      finished ||= !!choice?.finish_reason;
      const { content, tool_calls, reasoning_details, reasoning_content, reasoning } = choice?.delta ?? {};
      if (content || tool_calls?.length || reasoning_details?.length || reasoning_content || reasoning) heard();
      if (reasoning_details) message.reasoning_details = joinThoughts(message.reasoning_details ?? [], reasoning_details);
      if (reasoning_content) message.reasoning_content = (message.reasoning_content ?? '') + reasoning_content;
      for (const { index, id, function: f, ...rest } of tool_calls ?? []) {
        // Some providers leave the index out. Then a new id means a new call.
        const known = index === undefined ? message.tool_calls.findIndex((c) => !id || c.id === id) : indexes.indexOf(index);
        let call = message.tool_calls[index === undefined && !id ? message.tool_calls.length - 1 : known];
        if (!call) {
          indexes.push(index);
          message.tool_calls.push(call = { id: id ?? `call-${message.tool_calls.length}`, function: { name: '', arguments: '' } });
        }
        if (f?.name && !call.function.name) { call.function.name = f.name; live?.tool(f.name); }
        call.function.arguments += f?.arguments ?? '';
        const { type: _type, ...extra } = rest;
        Object.assign(call, extra);
      }
      if (content) { message.content += content; await live?.text(content); }
    }
  }
  if (!finished) return { error: { message: 'The answer stopped halfway.' } };
  return { choices: [{ message }], usage };
}

/** Thoughts arrive in slivers. Neighbouring slivers of one thought are put back together, as they were signed. */
function joinThoughts(whole: Dict[], parts: Dict[]): Dict[] {
  for (const part of parts) {
    const last = whole.at(-1);
    const field = ['text', 'summary'].find((f) => typeof part[f] === 'string' || (last && typeof last[f] === 'string' && part.signature));
    if (last && field && last.type === part.type && last.index === part.index && typeof last[field] === 'string') {
      const known = Object.fromEntries(Object.entries(part).filter(([, v]) => v !== null && v !== undefined));
      whole[whole.length - 1] = { ...last, ...known, [field]: `${last[field] as string}${(part[field] as string | undefined) ?? ''}` };
    } else whole.push(part);
  }
  return whole;
}
