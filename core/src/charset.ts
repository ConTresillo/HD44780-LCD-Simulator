/**
 * HD44780 character ROM, variant A00. Each glyph is seven 5-pixel rows written
 * as base-32 digits, so 'A' = "4ahhvhh" reads 00100 01010 10001 10001 11111 ...
 * Covers printable ASCII positions plus the common symbols; the katakana block
 * and remaining Greek letters are drawn as an outline box.
 */
const ASCII = [
  '0000000', '4444404', 'aaa0000', 'aavavaa', '4fke5u4', 'op248j3', 'cik8lid', 'c480000',
  '2488842', '8422248', '04lel40', '044v440', '0000c48', '000v000', '00000cc', '01248g0',
  'ehjlphe', '4c4444e', 'eh1248v', 'v2421he', '26aiv22', 'vgu11he', '68guhhe', 'v124888',
  'ehhehhe', 'ehhf12c', '0cc0cc0', '0cc0c48', '248g842', '00v0v00', 'g84248g', 'eh12404',
  'eh1dlle', 'ehhhvhh', 'uhhuhhu', 'ehggghe', 'sihhhis', 'vgguggv', 'vgguggg', 'ehgnhhf',
  'hhhvhhh', 'e44444e', '72222ic', 'hikokih', 'ggggggv', 'hrllhhh', 'hhpljhh', 'ehhhhhe',
  'uhhuggg', 'ehhhlid', 'uhhukih', 'fgge11u', 'v444444', 'hhhhhhe', 'hhhhha4', 'hhhllla',
  'hha4ahh', 'hhha444', 'v1248gv', 'e88888e', 'hav4v44', 'e22222e', '4ah0000', '000000v',
  '8420000', '00e1fhf', 'ggmphhu', '00egghe', '11djhhf', '00ehvge', '69s8888', '00fhf1e', 'ggmphhh',
  '40c444e', '20622ic', 'ggikoki', 'c44444e', '00qllhh', '00mphhh', '00ehhhe', '00uhugg', '00djf11',
  '00mpggg', '00ege1u', '88s8896', '00hhhjd', '00hhha4', '00hhlla', '00ha4ah', '00hhf1e', '00v248v',
  '2448442', '4444444', '8442448', '042v240', '048v840',
];

const EXTRA: Record<number, string> = {
  0xa5: '00cc000', // middle dot
  0xdf: 'eae0000', // degree
  0xe4: '00hhhjmg', // micro
  0xf4: '0ehharr', // omega
  0xf7: '00fahah', // pi
  0xfd: '040v040', // divide
  0xff: 'vvvvvvvv', // full block
};

const decode = (glyph: string): number[] => [...glyph.padEnd(8, '0')].map((c) => parseInt(c, 32));
const BLANK = decode('');
const UNKNOWN = decode('vhhhhhv');

/** Eight 5-bit rows for a character code. Codes 0-15 come from custom characters. */
export function glyphFor(code: number, customGlyphs: readonly number[][]): number[] {
  if (code < 16) return customGlyphs[code & 7] ?? BLANK;
  if (code < 0x20 || (code >= 0x80 && code < 0xa1)) return BLANK;
  const packed = ASCII[code - 0x20] ?? EXTRA[code];
  return packed ? decode(packed) : UNKNOWN;
}

/** Characters whose LCD code differs from their Unicode one. */
const TO_LCD: Record<string, number> = {
  '→': 0x7e, '←': 0x7f, '°': 0xdf, '·': 0xa5, 'µ': 0xe4, 'μ': 0xe4, 'Ω': 0xf4, 'π': 0xf7, '÷': 0xfd, '█': 0xff, '¥': 0x5c,
};
const FROM_LCD: Record<number, string> = Object.fromEntries(Object.entries(TO_LCD).map(([c, code]) => [code, c]));

export function charCode(char: string): number {
  const mapped = TO_LCD[char];
  if (mapped !== undefined) return mapped;
  const code = char.codePointAt(0) ?? 0x3f;
  if (code < 8) return code;
  // The A00 ROM has no backslash or tilde; show the nearest honest thing.
  return code >= 0x20 && code < 0x7e && code !== 0x5c ? code : 0x3f;
}

export function charLabel(code: number): string {
  if (code < 16) return `custom character ${code & 7}`;
  if (code === 0x20) return 'a space';
  if (FROM_LCD[code]) return `'${FROM_LCD[code]}'`;
  return code > 0x20 && code < 0x7e ? `'${String.fromCharCode(code)}'` : `character 0x${code.toString(16).toUpperCase()}`;
}
