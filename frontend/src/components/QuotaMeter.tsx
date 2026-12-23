import { useSession } from '../state/app-state';

function until(iso: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(iso) - Date.now()) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}

export function QuotaMeter() {
  const { me } = useSession();
  if (!me) return null;
  const { limit, remaining, resetsAt } = me.quota;
  return (
    <div className="quota">
      <p><strong>{remaining}</strong> of {limit} questions left today <span className="note">resets in {until(resetsAt)}</span></p>
      <meter min={0} max={Math.max(1, limit)} value={remaining} aria-label="Questions left today" />
    </div>
  );
}
