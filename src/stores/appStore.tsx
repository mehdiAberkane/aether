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
import { getPortableConfig } from "../services/configService";
import type { AetherPortableConfig } from "../types/config";
import type {
  HaConnectionStatus,
  NavPageId,
  ToastMessage,
  ToastSeverity,
} from "../types/navigation";

const DEFAULT_PORTABLE_CONFIG: AetherPortableConfig = {
  schemaVersion: 1,
  homeAssistantUrl: "http://localhost:8123",
  favorites: [],
  groups: [],
  scenes: [],
  automations: [],
  shortcuts: [],
};

interface PushToastInput {
  severity: ToastSeverity;
  title: string;
  description?: string;
  durationMs?: number;
}

interface AppContextValue {
  activePage: NavPageId;
  setActivePage: (page: NavPageId) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  haStatus: HaConnectionStatus;
  setHaStatus: (status: HaConnectionStatus) => void;
  portableConfig: AetherPortableConfig;
  setPortableConfig: (config: AetherPortableConfig) => void;
  refreshPortableConfig: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (input: PushToastInput) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [activePage, setActivePage] = useState<NavPageId>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [haStatus, setHaStatus] = useState<HaConnectionStatus>("disconnected");
  const [portableConfig, setPortableConfig] = useState<AetherPortableConfig>(
    DEFAULT_PORTABLE_CONFIG,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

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

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const refreshPortableConfig = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const loaded = await getPortableConfig();
      setPortableConfig(loaded);
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Configuration locale indisponible",
        description: String(err),
      });
    }
  }, [pushToast]);

  useEffect(() => {
    void refreshPortableConfig();
  }, [refreshPortableConfig]);

  const value = useMemo<AppContextValue>(
    () => ({
      activePage,
      setActivePage,
      searchQuery,
      setSearchQuery,
      haStatus,
      setHaStatus,
      portableConfig,
      setPortableConfig,
      refreshPortableConfig,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      activePage,
      searchQuery,
      haStatus,
      portableConfig,
      refreshPortableConfig,
      toasts,
      pushToast,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useAppStore doit être utilisé à l'intérieur d'un AppProvider.");
  }
  return ctx;
}
