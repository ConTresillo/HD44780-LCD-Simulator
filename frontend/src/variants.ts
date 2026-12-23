import { findInstruction, type Instruction } from '@lcd/core';

const isOption = (label: string) => !/^([01x]|A\d)$/.test(label);
const shorten = (s: string) => s.replace(/ \(.*\)/, '').replace('Underline cursor', 'Cursor').replace('Blinking block', 'Blink');

export interface Choice { bit: number; label: string; on: boolean; /** What 0 means, then what 1 means. */ values: [string, string] }

/** The option bits of an instruction and both things each can mean, read from the table the chip runs on. */
export function choicesOf(byte: number): Choice[] {
  const instruction = findInstruction(byte);
  if (!instruction) return [];
  return instruction.bits(byte).flatMap((b, i) => {
    if (!isOption(b.label)) return [];
    const bit = 7 - i;
    const meaning = (value: number) => shorten(instruction.bits(value)[i]!.meaning!);
    return [{ bit, label: b.label, on: ((byte >> bit) & 1) === 1, values: [meaning(byte & ~(1 << bit)), meaning(byte | (1 << bit))] }];
  });
}

export const rangeOf = (i: Instruction): [number, number] => [i.match, i.match | (~i.mask & 0xff)];
