'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * One modal for the whole app, built on the native <dialog>: focus is trapped and restored,
 * Escape closes it, and the page behind is inert. Clicking the backdrop also closes it.
 */
export function Modal({ open, onClose, title, meta, children, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; meta?: ReactNode; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className={`modal${wide ? ' wide' : ''}`} onClose={onClose} aria-labelledby="modal-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <div className="modal-in">
          <header className="modal-head">
            <div>
              <h2 id="modal-title">{title}</h2>
              {meta && <div className="modal-meta">{meta}</div>}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </header>
          <div className="modal-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/** A button that opens a modal. The content can be rendered on the server and passed in as children. */
export function ModalButton({ label, title, meta, icon, children, wide }: {
  label: ReactNode; title: ReactNode; meta?: ReactNode; icon?: ReactNode; children: ReactNode; wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost" onClick={() => setOpen(true)} aria-haspopup="dialog">{icon}{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} meta={meta} wide={wide}>{children}</Modal>
    </>
  );
}
