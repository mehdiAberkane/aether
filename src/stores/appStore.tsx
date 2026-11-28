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
import {
  callHaService,
  clearHaCredentials,
  getHaCredentialsStatus,
  getHaWsCredentials,
  saveHaCredentials,
} from "../services/haService";
import { HaWebSocketClient } from "../services/haWebSocket";
import type { AetherPortableConfig } from "../types/config";
import type { HaArea, HaCredentialsStatus, HaEntity } from "../types/ha";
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

const DEFAULT_HA_CREDS_STATUS: HaCredentialsStatus = {
  url: "http://localhost:8123",
  hasToken: false,
  tokenPreview: null,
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
  haVersion: string | null;
  haError: string | null;
  haCredentialsStatus: HaCredentialsStatus;
  entities: Record<string, HaEntity>;
  areas: Record<string, HaArea>;
  entityAreaMap: Record<string, string>;
  connectHa: () => Promise<void>;
  disconnectHa: () => void;
  saveAndConnectHa: (url: string, token?: string) => Promise<HaCredentialsStatus>;
  clearAndDisconnectHa: () => Promise<void>;
  callService: (
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
  ) => Promise<unknown>;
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
  const [haVersion, setHaVersion] = useState<string | null>(null);
  const [haError, setHaError] = useState<string | null>(null);
  const [haCredentialsStatus, setHaCredentialsStatus] =
    useState<HaCredentialsStatus>(DEFAULT_HA_CREDS_STATUS);
  const [entities, setEntities] = useState<Record<string, HaEntity>>({});
  const [areas, setAreas] = useState<Record<string, HaArea>>({});
  const [entityAreaMap, setEntityAreaMap] = useState<Record<string, string>>({});
  const [portableConfig, setPortableConfig] = useState<AetherPortableConfig>(
    DEFAULT_PORTABLE_CONFIG,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const timersRef = useRef<Map<string, number>>(new Map());
  const wsClientRef = useRef<HaWebSocketClient | null>(null);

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

  const disconnectHa = useCallback(() => {
    if (wsClientRef.current) {
      wsClientRef.current.disconnect();
      wsClientRef.current = null;
    }
    setHaStatus("disconnected");
    setHaError(null);
  }, []);

  const connectHa = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    if (wsClientRef.current) {
      wsClientRef.current.disconnect();
      wsClientRef.current = null;
    }

    try {
      const creds = await getHaWsCredentials();
      if (!creds) {
        setHaStatus("disconnected");
        setHaError(null);
        return;
      }

      const client = new HaWebSocketClient(creds.url, creds.token, {
        onStatusChange: (status, errMsg) => {
          setHaStatus(status);
          setHaError(errMsg ?? null);
        },
        onVersion: (version) => {
          setHaVersion(version);
        },
        onInitialData: (data) => {
          setEntities(data.entities);
          setAreas(data.areas);
          setEntityAreaMap(data.entityAreaMap);
        },
        onEntityChanged: (entityId, newState) => {
          setEntities((prev) => {
            if (newState === null) {
              const next = { ...prev };
              delete next[entityId];
              return next;
            }
            return { ...prev, [entityId]: newState };
          });
        },
      });

      wsClientRef.current = client;
      client.connect();
    } catch (err: unknown) {
      setHaStatus("disconnected");
      setHaError(String(err));
    }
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

  const saveAndConnectHa = useCallback(
    async (url: string, token?: string): Promise<HaCredentialsStatus> => {
      const status = await saveHaCredentials(url, token);
      setHaCredentialsStatus(status);
      setPortableConfig((prev) => ({ ...prev, homeAssistantUrl: status.url }));
      await connectHa();
      return status;
    },
    [connectHa],
  );

  const clearAndDisconnectHa = useCallback(async () => {
    disconnectHa();
    await clearHaCredentials();
    setHaCredentialsStatus(DEFAULT_HA_CREDS_STATUS);
    setHaVersion(null);
    setEntities({});
    setAreas({});
    setEntityAreaMap({});
  }, [disconnectHa]);

  const callService = useCallback(
    async (
      domain: string,
      service: string,
      serviceData?: Record<string, unknown>,
    ): Promise<unknown> => {
      try {
        return await callHaService(domain, service, serviceData);
      } catch (err: unknown) {
        pushToast({
          severity: "error",
          title: `Échec de l'action ${domain}.${service}`,
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
      wsClientRef.current?.disconnect();
      wsClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    void refreshPortableConfig();
    if (!isTauriRuntime()) {
      return;
    }
    let cancelled = false;
    getHaCredentialsStatus()
      .then((status) => {
        if (cancelled) return;
        setHaCredentialsStatus(status);
        if (status.hasToken) {
          void connectHa();
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setHaError(String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshPortableConfig, connectHa]);

  const value = useMemo<AppContextValue>(
    () => ({
      activePage,
      setActivePage,
      searchQuery,
      setSearchQuery,
      haStatus,
      haVersion,
      haError,
      haCredentialsStatus,
      entities,
      areas,
      entityAreaMap,
      connectHa,
      disconnectHa,
      saveAndConnectHa,
      clearAndDisconnectHa,
      callService,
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
      haVersion,
      haError,
      haCredentialsStatus,
      entities,
      areas,
      entityAreaMap,
      connectHa,
      disconnectHa,
      saveAndConnectHa,
      clearAndDisconnectHa,
      callService,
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
