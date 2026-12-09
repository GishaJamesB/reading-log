import { useEffect, useRef, type ReactNode } from "react";

/** A modal dialog; Escape or the backdrop calls onClose. */
export function Dialog({ title, onClose, children, className }: {
  title?: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref} className={className}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="dialog-body">
        {title && <h3>{title}</h3>}
        {children}
      </div>
    </dialog>
  );
}
