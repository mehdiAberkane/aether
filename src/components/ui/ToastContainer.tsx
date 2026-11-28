import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ToastMessage, ToastSeverity } from "../../types/navigation";

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const SEVERITY_STYLES: Record<ToastSeverity, string> = {
  success: "border-emerald-500/35 bg-slate-900/95 text-emerald-200",
  error: "border-rose-500/40 bg-slate-900/95 text-rose-200",
  warning: "border-amber-500/35 bg-slate-900/95 text-amber-200",
  info: "border-sky-500/35 bg-slate-900/95 text-sky-200",
};

function ToastIcon({ severity }: { severity: ToastSeverity }) {
  switch (severity) {
    case "success":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
    case "error":
      return <XCircle className="h-4 w-4 shrink-0 text-rose-400" />;
    case "warning":
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
    case "info":
      return <Info className="h-4 w-4 shrink-0 text-sky-400" />;
  }
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-88 max-w-[calc(100vw-2.5rem)] flex-col gap-2.5"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-xl shadow-black/40 backdrop-blur-md ${SEVERITY_STYLES[toast.severity]}`}
          role="status"
        >
          <div className="mt-0.5">
            <ToastIcon severity={toast.severity} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-100">{toast.title}</p>
            {toast.description && (
              <p className="mt-0.5 text-xs text-slate-300/90 break-words">
                {toast.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Fermer la notification"
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
