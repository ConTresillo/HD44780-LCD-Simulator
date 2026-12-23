/**
 * Playbooks for doing a job on the display well. An AI sees the short list and
 * loads the one it needs, so the details cost nothing until they are useful.
 * To add one, add an entry: the tool, the prompts and the README need no change.
 */
export interface Skill { id: string; title: string; when: string; how: string }

const GLYPHS: Record<string, number[]> = {
  heart: [0, 10, 31, 31, 14, 4, 0, 0],
  smiley: [0, 10, 10, 0, 17, 14, 0, 0],
  bell: [4, 14, 14, 14, 31, 0, 4, 0],
  thermometer: [4, 10, 10, 14, 14, 31, 31, 14],
  drop: [4, 4, 10, 10, 17, 17, 17, 14],
  battery: [14, 27, 17, 17, 31, 31, 31, 31],
  tick: [0, 1, 3, 22, 28, 8, 0, 0],
  'arrow up': [4, 14, 21, 4, 4, 4, 4, 0],
};

export const SKILLS: readonly Skill[] = [
  { id: 'layout', title: 'Lay out text', when: 'writing, centring or aligning text over one or more lines',
    how: `1. Take rows and cols from the state. Text past the last column goes to memory you cannot see, so shorten it or use the scroll skill.
2. To centre, start at column floor((cols - length) / 2). To align right, start at cols - length.
3. Send it all with one run_steps call: start (if the display is off) or clear, then one print per line with its own row and col.
4. To replace part of a line, print over it and pad with spaces. Clearing first makes a real display flicker.` },
  { id: 'custom-characters', title: 'Draw custom characters', when: 'drawing an icon, a symbol or a small picture',
    how: `1. A character is 8 rows of 5 pixels. Each row is a number 0-31: the left pixel is 16, then 8, 4, 2, 1. Keep the last row 0 so the cursor line stays free.
2. There are 8 slots (0-7). Redefining a slot changes every copy of it already on the screen.
3. In one run_steps call: a character step to store it, then a print step with its slot in braces to show it: "{0}" for slot 0, "I {0} LCD" inside text.
4. Ready to use: ${Object.entries(GLYPHS).map(([name, rows]) => `${name} [${rows.join(',')}]`).join('; ')}.` },
  { id: 'scroll', title: 'Show long text', when: 'text is longer than the line, or should move',
    how: `1. With two lines, each line has 40 places in memory and the glass shows only the first few. Print up to 40 characters on one row.
2. Slide the window with a shift step: what "display", direction "left", times = how far. The memory does not change.
3. Both lines always move together. The text comes back after 40 shifts, or at once with byte 0x02 and rs 0 (return home).` },
  { id: 'progress-bar', title: 'Draw a bar', when: 'showing a level, a percentage or progress',
    how: `1. A full cell is the built-in block, byte 0xFF with rs 1. Part cells are custom characters with every row set to 16, 24, 28 or 30, for 1 to 4 columns.
2. Columns to fill = round(percent / 100 * width * 5). Full cells = that divided by 5. The remainder picks the part cell.
3. Print the number beside or above it, such as 65%.` },
  { id: 'blank-screen', title: 'Find out why nothing shows', when: 'the screen is blank, shows blocks or shows garbage',
    how: `1. Call read_display. Display off: send 0x0C with rs 0. Text at a column past the last one: move the cursor back. Shift not 0: send 0x02 with rs 0.
2. Characters that did not appear were often sent with rs 0, so they ran as instructions.
3. On a real module, turn the contrast knob first: it is the usual cause. One row of solid blocks means power is fine but start-up never ran. Garbage usually means 4-bit and 8-bit mode disagree, or a missing wire between the grounds.
4. Name the one cause you found and fix it. Do not list everything.` },
  { id: 'four-bit', title: 'Use four data wires', when: 'asked about 4-bit mode or wiring to an Arduino',
    how: `1. Send 0x20 with rs 0. The chip was in 8-bit mode, so it reads that in one pulse and switches.
2. From then on each byte takes two pulses on D4-D7: the high half first, then the low half. The tools do this for you.
3. Then 0x28 (4 wires, two lines), 0x0C, 0x01, 0x06. To go back, send 0x38.
4. Why people do it: it saves four pins. RS and EN are still needed, and RW can go to ground.` },
];

export const skillText = (skill: Skill): string => `${skill.title}\n${skill.how}`;
