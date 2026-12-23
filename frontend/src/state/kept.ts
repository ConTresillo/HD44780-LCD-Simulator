import { useState } from 'react';

const values = new Map<string, unknown>();

/** useState for something typed into a panel, so moving or hiding the panel does not lose it. */
export function useKept<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, set] = useState<T>(() => (values.has(key) ? values.get(key) as T : initial));
  return [value, (next) => { values.set(key, next); set(next); }];
}
