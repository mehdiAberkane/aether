import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NavPageId, ToastMessage, ToastSeverity } from "../types/navigation";

export interface PushToastInput {
  severity: ToastSeverity;
  title: string;
  description?: string;
  durationMs?: number;
}

export interface UiStateValue {
  activePage: NavPageId;
  searchQuery: string;
  toasts: ToastMessage[];
}

export interface UiActionsValue {
  setActivePage: (page: NavPageId) => void;
  setSearchQuery: (query: string) => void;
  pushToast: (input: PushToastInput) => void;
  dismissToast: (id: string) => void;
}

export type UiContextValue = UiStateValue & UiActionsValue;

const UiStateContext = createContext<UiStateValue | null>(null);
const UiActionsContext = createContext<UiActionsValue | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [activePage, setActivePage] = useState<NavPageId>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ severity, title, description, durationMs = 4500 }: PushToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, severity, title, description }]);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, durationMs);
        timersRef.current.set(id, timer);
      }
    },
    [],
  );

  const actions = useMemo<UiActionsValue>(
    () => ({
      setActivePage,
      setSearchQuery,
      pushToast,
      dismissToast,
    }),
    [pushToast, dismissToast],
  );

  const state = useMemo<UiStateValue>(
    () => ({
      activePage,
      searchQuery,
      toasts,
    }),
    [activePage, searchQuery, toasts],
  );

  return (
    <UiActionsContext.Provider value={actions}>
      <UiStateContext.Provider value={state}>{children}</UiStateContext.Provider>
    </UiActionsContext.Provider>
  );
}

export function useUiActions(): UiActionsValue {
  const ctx = useContext(UiActionsContext);
  if (!ctx) {
    throw new Error("useUiActions doit être utilisé à l'intérieur d'un UiProvider.");
  }
  return ctx;
}

export function useUiStore(): UiContextValue {
  const state = useContext(UiStateContext);
  const actions = useContext(UiActionsContext);
  if (!state || !actions) {
    throw new Error("useUiStore doit être utilisé à l'intérieur d'un UiProvider.");
  }
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}
