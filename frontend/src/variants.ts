import { findInstruction, type Instruction } from '@lcd/core';

const isOption = (label: string) => !/^([01x]|A\d)$/.test(label);

/** Every combination of an instruction's option bits, read from the table the chip runs on. */
export function variantsOf(byte: number): { value: number; text: string }[] {
  const instruction = findInstruction(byte);
  if (!instruction) return [];
  const options = instruction.bits(instruction.match).flatMap((b, i) => (isOption(b.label) ? [7 - i] : []));
  if (options.length === 0) return [];
  return Array.from({ length: 1 << options.length }, (_, n) => {
    const value = options.reduce((v, bit, i) => ((n >> (options.length - 1 - i)) & 1 ? v | (1 << bit) : v), instruction.match);
    return { value, text: instruction.bits(value).filter((b) => isOption(b.label)).map((b) => shorten(b.meaning!)).join(', ') };
  });
}

const shorten = (s: string) => s.replace('Underline cursor', 'cursor').replace('Blinking block', 'blink').replace(/ \(.*\)/, '').replace(/^./, (c) => c.toLowerCase());

export const rangeOf = (i: Instruction): [number, number] => [i.match, i.match | (~i.mask & 0xff)];
