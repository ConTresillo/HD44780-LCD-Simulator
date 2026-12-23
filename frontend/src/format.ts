export const hex = (n: number, digits = 2) => `0x${n.toString(16).toUpperCase().padStart(digits, '0')}`;
export const bin = (n: number, digits = 8) => n.toString(2).padStart(digits, '0');
