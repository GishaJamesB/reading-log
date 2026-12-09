import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Dialog } from "./Dialog.tsx";

type Ask = (message: string, confirmLabel: string) => Promise<boolean>;
interface Ui { confirm: Ask; toast: (message: string) => void }
const UiContext = createContext<Ui | null>(null);

/** Provides useConfirm() and useToast() to everything inside it. */
export function UiProvider({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<{ message: string; label: string; resolve: (ok: boolean) => void } | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const confirm = useCallback<Ask>((message, label) =>
    new Promise((resolve) => setAsking({ message, label, resolve })), []);
  const toast = useCallback((message: string) => {
    setToastText(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastText(null), 4000);
  }, []);
  const answer = (ok: boolean) => { asking?.resolve(ok); setAsking(null); };

  return (
    <UiContext.Provider value={{ confirm, toast }}>
      {children}
      {asking && (
        <Dialog className="confirm" onClose={() => answer(false)}>
          <p style={{ marginTop: 0 }}>{asking.message}</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => answer(false)}>Cancel</button>
            <button type="button" className="danger" autoFocus onClick={() => answer(true)}>{asking.label}</button>
          </div>
        </Dialog>
      )}
      {toastText && <div className="toast" role="status">{toastText}</div>}
    </UiContext.Provider>
  );
}

function useUi(): Ui {
  const ui = useContext(UiContext);
  if (!ui) throw new Error("useConfirm/useToast need a UiProvider");
  return ui;
}

/** Ask the user to confirm; resolves true only if they press the confirm button. */
export function useConfirm(): Ask { return useUi().confirm; }
export function useToast(): (message: string) => void { return useUi().toast; }
