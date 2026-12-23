import { useEffect, useRef, type ReactNode } from 'react';

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open) ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onClose={() => { if (!ref.current?.open) onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="neon-title">{title}</h2>
          <button className="key square" onClick={onClose} aria-label="Close">×</button>
        </header>
        {open && children}
      </div>
    </dialog>
  );
}
