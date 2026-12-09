import { useEffect, useRef, type ReactNode } from "react";
import { isBackdropClick } from "./helpers.ts";

/**
 * A modal dialog. Escape or a click on the backdrop calls onDismiss (forms
 * pass one that asks before throwing away typed text); defaults to onClose.
 */
export function Dialog({ title, onClose, onDismiss, children, className }: {
  title?: string; onClose: () => void; onDismiss?: () => void; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const downOn = useRef<EventTarget | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  const dismiss = onDismiss ?? onClose;
  return (
    <dialog
      ref={ref} className={className}
      onCancel={(e) => { e.preventDefault(); dismiss(); }}
      onMouseDown={(e) => { downOn.current = e.target; }}
      onClick={(e) => { if (isBackdropClick(downOn.current, e.target, ref.current)) dismiss(); }}
    >
      <div className="dialog-body">
        {title && <h3>{title}</h3>}
        {children}
      </div>
    </dialog>
  );
}
