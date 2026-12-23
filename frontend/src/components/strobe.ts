import { useSimulator } from '../state/app-state';

/** What anything showing the EN line needs: lit while EN is high, and one flash each time it falls. */
export function useStrobe() {
  const { sim, enable, pulses } = useSimulator('enable', 'pulses');
  return { sim, enable, 'data-high': enable || undefined, 'data-beat': pulses ? pulses % 2 : undefined };
}
