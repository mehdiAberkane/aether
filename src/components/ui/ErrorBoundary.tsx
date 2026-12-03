import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Copy, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  copied: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    error: null,
    copied: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Aether ErrorBoundary]", error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ error: null, copied: false });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleCopy = async () => {
    const { error } = this.state;
    if (!error || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      const payload = `${error.name}: ${error.message}\n${error.stack ?? ""}`;
      await navigator.clipboard.writeText(payload.trim());
      this.setState({ copied: true });
    } catch {
      // Ignore clipboard write errors in restricted contexts.
    }
  };

  render() {
    const { error, copied } = this.state;
    if (!error) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-screen items-center justify-center bg-[#090d16] p-6 text-slate-100">
        <div
          role="alert"
          className="flex w-full max-w-lg flex-col gap-5 rounded-2xl border border-rose-500/30 bg-slate-900/95 p-6 shadow-2xl shadow-black/60"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-50">
                Une erreur inattendue est survenue
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                L&apos;interface d&apos;Aether a rencontré un problème d&apos;affichage.
                Vos appareils et votre configuration locale restent intacts.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 font-mono text-xs text-rose-200 break-words">
            {error.message || "Erreur d'exécution inconnue"}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => void this.handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copied ? "Diagnostic copié" : "Copier le détail"}</span>
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 cursor-pointer"
            >
              <span>Réessayer</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Recharger Aether</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
