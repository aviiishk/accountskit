'use client';
import { CheckCircle2, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from './button.tsx';
import { Textarea } from './forms.tsx';

/** The browser's own modal dialog: it traps focus, closes on Escape and returns focus afterwards. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={id}
      className="ak-pop max-h-[calc(100dvh-32px)] w-[min(520px,calc(100vw-32px))] overflow-y-auto rounded-lg bg-canvas text-body shadow-modal"
    >
      {open && (
        <div className="p-5 md:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div className="min-w-0 wrap-anywhere">
              <h2 id={id} className="text-lg font-semibold">
                {title}
              </h2>
              {description && <div className="mt-1.5 text-sm text-muted">{description}</div>}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-sm text-muted hover:bg-surface-sunken hover:text-ink"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Asks before an important action. With askReason, the reason is required and goes into the audit log. */
export function Confirm({
  open,
  onClose,
  title,
  body,
  action,
  danger = false,
  askReason = false,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: ReactNode;
  action: string;
  danger?: boolean;
  askReason?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const close = () => {
    setReason('');
    setError(undefined);
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} title={title} description={body}>
      <form
        method="post"
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          try {
            await onConfirm(reason.trim());
            close();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {askReason && (
          <Textarea
            label="Reason"
            hint="At least 5 characters. Saved in the audit log."
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        {error && (
          <p role="alert" className="text-sm text-[#b91c1c]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="tertiary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant={danger ? 'destructive' : 'primary'} busy={busy}>
            {action}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
/** For small confirmations after the server has answered. Errors are shown in place instead. */
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => setToast({ id: Date.now(), message }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center">
        {toast && (
          <div
            key={toast.id}
            className="ak-pop flex items-center gap-2.5 rounded-sm bg-ink px-4 py-3 text-sm text-white"
          >
            <CheckCircle2 size={18} className="ak-draw shrink-0" aria-hidden />
            {toast.message}
          </div>
        )}
      </div>
    </ToastContext>
  );
}
