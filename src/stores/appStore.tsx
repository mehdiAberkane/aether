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
import { listen } from "@tauri-apps/api/event";
import { getPortableConfig, savePortableConfig } from "../services/configService";
import {
  callHaService,
  clearHaCredentials,
  getHaCredentialsStatus,
  getHaWsCredentials,
  saveHaCredentials,
} from "../services/haService";
import { HaWebSocketClient } from "../services/haWebSocket";
import {
  EMPTY_SHORTCUT_REPORT,
  getShortcutSyncStatus,
  type ShortcutSyncReport,
  type ShortcutTriggeredPayload,
} from "../services/shortcutsService";
import type { TrayActionPayload } from "../services/systemService";
import {
  INITIAL_UPDATE_STATE,
  checkForAppUpdate,
  downloadAndInstallAppUpdate,
  getAppVersion,
  relaunchApp,
  type PendingUpdateHandle,
  type UpdateState,
} from "../services/updaterService";
import type {
  AetherPortableConfig,
  DeviceGroup,
  ShortcutBinding,
} from "../types/config";
import type { HaArea, HaCredentialsStatus, HaEntity } from "../types/ha";
import type {
  HaConnectionStatus,
  NavPageId,
  ToastMessage,
  ToastSeverity,
} from "../types/navigation";
import { getEntityDomain, isEntityActive } from "../utils/haEntities";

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

export interface LightStateUpdate {
  brightness?: number;
  color_temp_kelvin?: number;
  rgb_color?: [number, number, number];
}

interface AppContextValue {
  activePage: NavPageId;
  setActivePage: (page: NavPageId) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  appVersion: string;
  updateState: UpdateState;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
  dismissUpdateBanner: () => void;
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
  toggleEntity: (entity: HaEntity) => Promise<void>;
  setLightState: (entityId: string, update: LightStateUpdate) => Promise<void>;
  toggleFavorite: (entityId: string) => Promise<void>;
  saveGroup: (group: DeviceGroup) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  toggleGroup: (groupId: string, forceState?: "on" | "off") => Promise<void>;
  setGroupLightState: (
    groupId: string,
    update: LightStateUpdate,
  ) => Promise<void>;
  shortcutStatus: ShortcutSyncReport;
  saveShortcut: (shortcut: ShortcutBinding) => Promise<void>;
  deleteShortcut: (shortcutId: string) => Promise<void>;
  toggleShortcutEnabled: (shortcutId: string, enabled: boolean) => Promise<void>;
  refreshShortcutStatus: () => Promise<void>;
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
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [updateState, setUpdateState] =
    useState<UpdateState>(INITIAL_UPDATE_STATE);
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
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutSyncReport>(
    EMPTY_SHORTCUT_REPORT,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const timersRef = useRef<Map<string, number>>(new Map());
  const wsClientRef = useRef<HaWebSocketClient | null>(null);
  const portableConfigRef = useRef<AetherPortableConfig>(portableConfig);
  const entitiesRef = useRef<Record<string, HaEntity>>(entities);
  const updateHandleRef = useRef<PendingUpdateHandle | null>(null);

  useEffect(() => {
    portableConfigRef.current = portableConfig;
  }, [portableConfig]);

  useEffect(() => {
    entitiesRef.current = entities;
  }, [entities]);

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

  const dismissUpdateBanner = useCallback(() => {
    setUpdateState((prev) => ({ ...prev, bannerDismissed: true }));
  }, []);

  const checkForUpdates = useCallback(
    async (manual = false) => {
      if (!isTauriRuntime()) {
        if (manual) {
          pushToast({
            severity: "info",
            title: "Mises à jour indisponibles dans le navigateur",
            description: "Utilisez l'application Windows Aether pour vérifier les mises à jour.",
          });
        }
        return;
      }

      setUpdateState((prev) => ({
        ...prev,
        status: "checking",
        error: null,
      }));

      try {
        const update = await checkForAppUpdate();
        const checkedAt = new Date().toISOString();

        if (update) {
          if (updateHandleRef.current && updateHandleRef.current !== update) {
            void updateHandleRef.current.close().catch(() => {});
          }
          updateHandleRef.current = update;
          setUpdateState({
            status: "available",
            availableUpdate: {
              version: update.version,
              currentVersion: update.currentVersion,
              date: update.date,
              body: update.body,
            },
            downloadedBytes: 0,
            totalBytes: null,
            progressPercent: null,
            error: null,
            lastCheckedAt: checkedAt,
            bannerDismissed: false,
          });
          pushToast({
            severity: "info",
            title: `Mise à jour v${update.version} disponible`,
            description: "Ouvrez Paramètres pour consulter les notes de version et installer.",
            durationMs: 6500,
          });
        } else {
          setUpdateState((prev) => ({
            ...prev,
            status: "up-to-date",
            availableUpdate: null,
            error: null,
            lastCheckedAt: checkedAt,
          }));
          if (manual) {
            pushToast({
              severity: "success",
              title: "Aether est à jour",
              description: `Vous utilisez déjà la dernière version disponible.`,
            });
          }
        }
      } catch (err: unknown) {
        const msg = String(err);
        if (manual) {
          setUpdateState((prev) => ({
            ...prev,
            status: "error",
            error: msg,
            lastCheckedAt: new Date().toISOString(),
          }));
          pushToast({
            severity: "error",
            title: "Impossible de vérifier les mises à jour",
            description: msg,
          });
        } else {
          // Vérification silencieuse au démarrage : ne pas bloquer ni déranger hors ligne.
          setUpdateState((prev) => ({
            ...prev,
            status: prev.availableUpdate ? "available" : "idle",
          }));
        }
      }
    },
    [pushToast],
  );

  const installAvailableUpdate = useCallback(async () => {
    const handle = updateHandleRef.current;
    if (!handle) {
      return;
    }

    setUpdateState((prev) => ({
      ...prev,
      status: "downloading",
      downloadedBytes: 0,
      totalBytes: null,
      progressPercent: 0,
      error: null,
    }));

    let downloaded = 0;
    let total: number | null = null;

    try {
      await downloadAndInstallAppUpdate(handle, (event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? null;
          downloaded = 0;
          setUpdateState((prev) => ({
            ...prev,
            status: "downloading",
            downloadedBytes: 0,
            totalBytes: total,
            progressPercent: 0,
          }));
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          const pct =
            total && total > 0
              ? Math.min(100, Math.round((downloaded / total) * 100))
              : null;
          setUpdateState((prev) => ({
            ...prev,
            downloadedBytes: downloaded,
            totalBytes: total,
            progressPercent: pct,
          }));
        } else if (event.event === "Finished") {
          setUpdateState((prev) => ({
            ...prev,
            status: "installing",
            progressPercent: 100,
          }));
        }
      });

      await relaunchApp();
    } catch (err: unknown) {
      const msg = String(err);
      setUpdateState((prev) => ({
        ...prev,
        status: "error",
        error: msg,
      }));
      pushToast({
        severity: "error",
        title: "Échec de l'installation de la mise à jour",
        description: msg,
      });
    }
  }, [pushToast]);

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

  const toggleEntity = useCallback(
    async (entity: HaEntity) => {
      const domain = getEntityDomain(entity.entity_id);
      const currentlyActive = isEntityActive(entity);
      const service = currentlyActive ? "turn_off" : "turn_on";
      const optimisticState = currentlyActive ? "off" : "on";
      const previous = entitiesRef.current[entity.entity_id];

      setEntities((prev) => {
        const cur = prev[entity.entity_id];
        if (!cur) return prev;
        return {
          ...prev,
          [entity.entity_id]: { ...cur, state: optimisticState },
        };
      });

      try {
        await callService(domain, service, { entity_id: entity.entity_id });
      } catch {
        if (previous) {
          setEntities((prev) => ({
            ...prev,
            [entity.entity_id]: previous,
          }));
        }
      }
    },
    [callService],
  );

  const setLightState = useCallback(
    async (entityId: string, update: LightStateUpdate) => {
      const previous = entitiesRef.current[entityId];

      setEntities((prev) => {
        const cur = prev[entityId];
        if (!cur) return prev;
        return {
          ...prev,
          [entityId]: {
            ...cur,
            state: "on",
            attributes: {
              ...cur.attributes,
              ...(update.brightness !== undefined
                ? { brightness: update.brightness }
                : {}),
              ...(update.color_temp_kelvin !== undefined
                ? { color_temp_kelvin: update.color_temp_kelvin }
                : {}),
              ...(update.rgb_color !== undefined
                ? { rgb_color: update.rgb_color }
                : {}),
            },
          },
        };
      });

      try {
        await callService("light", "turn_on", {
          entity_id: entityId,
          ...update,
        });
      } catch {
        if (previous) {
          setEntities((prev) => ({
            ...prev,
            [entityId]: previous,
          }));
        }
      }
    },
    [callService],
  );

  const toggleFavorite = useCallback(
    async (entityId: string) => {
      const prevConfig = portableConfigRef.current;
      const exists = prevConfig.favorites.includes(entityId);
      const nextFavorites = exists
        ? prevConfig.favorites.filter((id) => id !== entityId)
        : [...prevConfig.favorites, entityId];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        favorites: nextFavorites,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer le favori",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const saveGroup = useCallback(
    async (group: DeviceGroup) => {
      const prevConfig = portableConfigRef.current;
      const exists = prevConfig.groups.some((g) => g.id === group.id);
      const nextGroups = exists
        ? prevConfig.groups.map((g) => (g.id === group.id ? group : g))
        : [...prevConfig.groups, group];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        groups: nextGroups,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
        pushToast({
          severity: "success",
          title: exists ? "Groupe mis à jour" : "Groupe créé",
          description: `« ${group.name} » (${group.entityIds.length} appareil(s)) enregistré.`,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer le groupe",
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  const deleteGroup = useCallback(
    async (groupId: string) => {
      const prevConfig = portableConfigRef.current;
      const target = prevConfig.groups.find((g) => g.id === groupId);
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        groups: prevConfig.groups.filter((g) => g.id !== groupId),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
        pushToast({
          severity: "info",
          title: "Groupe supprimé",
          description: target ? `« ${target.name} » a été retiré.` : undefined,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de supprimer le groupe",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const toggleGroup = useCallback(
    async (groupId: string, forceState?: "on" | "off") => {
      const group = portableConfigRef.current.groups.find(
        (g) => g.id === groupId,
      );
      if (!group || group.entityIds.length === 0) return;

      const anyActive = group.entityIds.some((id) => {
        const ent = entitiesRef.current[id];
        return ent ? isEntityActive(ent) : false;
      });
      const targetState = forceState ?? (anyActive ? "off" : "on");
      const service = targetState === "on" ? "turn_on" : "turn_off";

      setEntities((prev) => {
        const next = { ...prev };
        for (const entityId of group.entityIds) {
          const cur = next[entityId];
          if (cur) {
            next[entityId] = { ...cur, state: targetState };
          }
        }
        return next;
      });

      await Promise.allSettled(
        group.entityIds.map((entityId) =>
          callService(getEntityDomain(entityId), service, {
            entity_id: entityId,
          }),
        ),
      );
    },
    [callService],
  );

  const setGroupLightState = useCallback(
    async (groupId: string, update: LightStateUpdate) => {
      const group = portableConfigRef.current.groups.find(
        (g) => g.id === groupId,
      );
      if (!group) return;

      const lightIds = group.entityIds.filter(
        (id) => getEntityDomain(id) === "light",
      );
      if (lightIds.length === 0) return;

      setEntities((prev) => {
        const next = { ...prev };
        for (const entityId of lightIds) {
          const cur = next[entityId];
          if (cur) {
            next[entityId] = {
              ...cur,
              state: "on",
              attributes: {
                ...cur.attributes,
                ...(update.brightness !== undefined
                  ? { brightness: update.brightness }
                  : {}),
                ...(update.color_temp_kelvin !== undefined
                  ? { color_temp_kelvin: update.color_temp_kelvin }
                  : {}),
                ...(update.rgb_color !== undefined
                  ? { rgb_color: update.rgb_color }
                  : {}),
              },
            };
          }
        }
        return next;
      });

      await Promise.allSettled(
        lightIds.map((entityId) =>
          callService("light", "turn_on", {
            entity_id: entityId,
            ...update,
          }),
        ),
      );
    },
    [callService],
  );

  const refreshShortcutStatus = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const report = await getShortcutSyncStatus();
      setShortcutStatus(report);
    } catch {
      // Silencieux hors runtime Tauri ou au démarrage.
    }
  }, []);

  const saveShortcut = useCallback(
    async (shortcut: ShortcutBinding) => {
      const prevConfig = portableConfigRef.current;
      const exists = prevConfig.shortcuts.some((s) => s.id === shortcut.id);
      const nextShortcuts = exists
        ? prevConfig.shortcuts.map((s) => (s.id === shortcut.id ? shortcut : s))
        : [...prevConfig.shortcuts, shortcut];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        shortcuts: nextShortcuts,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
        const report = await getShortcutSyncStatus();
        setShortcutStatus(report);
        const regError = report.errors[shortcut.id];
        if (shortcut.enabled && regError) {
          pushToast({
            severity: "error",
            title: `Conflit Windows pour ${shortcut.accelerator}`,
            description: regError,
            durationMs: 7000,
          });
        } else {
          pushToast({
            severity: "success",
            title: exists ? "Raccourci mis à jour" : "Raccourci enregistré",
            description: shortcut.enabled
              ? `${shortcut.accelerator} est actif globalement sous Windows.`
              : `${shortcut.accelerator} enregistré (désactivé).`,
          });
        }
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer le raccourci",
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  const deleteShortcut = useCallback(
    async (shortcutId: string) => {
      const prevConfig = portableConfigRef.current;
      const target = prevConfig.shortcuts.find((s) => s.id === shortcutId);
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        shortcuts: prevConfig.shortcuts.filter((s) => s.id !== shortcutId),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
        const report = await getShortcutSyncStatus();
        setShortcutStatus(report);
        pushToast({
          severity: "info",
          title: "Raccourci supprimé",
          description: target
            ? `${target.accelerator} a été libéré.`
            : undefined,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de supprimer le raccourci",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const toggleShortcutEnabled = useCallback(
    async (shortcutId: string, enabled: boolean) => {
      const prevConfig = portableConfigRef.current;
      const target = prevConfig.shortcuts.find((s) => s.id === shortcutId);
      if (!target) return;
      const updated: ShortcutBinding = { ...target, enabled };
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        shortcuts: prevConfig.shortcuts.map((s) =>
          s.id === shortcutId ? updated : s,
        ),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await savePortableConfig(nextConfig);
        const report = await getShortcutSyncStatus();
        setShortcutStatus(report);
        const regError = report.errors[shortcutId];
        if (enabled && regError) {
          pushToast({
            severity: "error",
            title: `Conflit Windows pour ${target.accelerator}`,
            description: regError,
            durationMs: 7000,
          });
        }
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de modifier l'état du raccourci",
          description: String(err),
        });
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
      if (updateHandleRef.current) {
        void updateHandleRef.current.close().catch(() => {});
        updateHandleRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | null = null;
    let active = true;

    void listen<TrayActionPayload>("aether:tray-action", (event) => {
      const payload = event.payload;
      const cfg = portableConfigRef.current;

      if (payload.actionType === "toggle_group") {
        const group = cfg.groups.find((g) => g.id === payload.targetId);
        if (!group || group.entityIds.length === 0) return;
        const anyOn = group.entityIds.some((id) => {
          const ent = entitiesRef.current[id];
          return ent ? isEntityActive(ent) : false;
        });
        const service = anyOn ? "turn_off" : "turn_on";
        void Promise.allSettled(
          group.entityIds.map((entityId) =>
            callService(getEntityDomain(entityId), service, {
              entity_id: entityId,
            }),
          ),
        );
      } else if (payload.actionType === "run_scene") {
        const scene = cfg.scenes.find((s) => s.id === payload.targetId);
        if (!scene) return;
        void Promise.allSettled(
          scene.actions.map((action) => {
            const domain = getEntityDomain(action.entityId);
            const service = action.state === "on" ? "turn_on" : "turn_off";
            const data: Record<string, unknown> = { entity_id: action.entityId };
            if (action.state === "on") {
              if (typeof action.brightness === "number") {
                data.brightness = action.brightness;
              }
              if (typeof action.colorTempKelvin === "number") {
                data.color_temp_kelvin = action.colorTempKelvin;
              }
              if (Array.isArray(action.rgbColor)) {
                data.rgb_color = action.rgbColor;
              }
            }
            return callService(domain, service, data);
          }),
        );
      }
    }).then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [callService]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | null = null;
    let active = true;

    void listen<ShortcutTriggeredPayload>(
      "aether:shortcut-triggered",
      (event) => {
        const payload = event.payload;
        const cfg = portableConfigRef.current;

        if (payload.actionType === "toggle_entity" && payload.targetId) {
          const ent = entitiesRef.current[payload.targetId];
          if (ent) {
            void toggleEntity(ent);
          } else {
            void callService(getEntityDomain(payload.targetId), "toggle", {
              entity_id: payload.targetId,
            });
          }
        } else if (payload.actionType === "toggle_group" && payload.targetId) {
          void toggleGroup(payload.targetId);
        } else if (payload.actionType === "run_scene" && payload.targetId) {
          const scene = cfg.scenes.find((s) => s.id === payload.targetId);
          if (!scene) return;
          void Promise.allSettled(
            scene.actions.map((action) => {
              const domain = getEntityDomain(action.entityId);
              const service = action.state === "on" ? "turn_on" : "turn_off";
              const data: Record<string, unknown> = {
                entity_id: action.entityId,
              };
              if (action.state === "on") {
                if (typeof action.brightness === "number") {
                  data.brightness = action.brightness;
                }
                if (typeof action.colorTempKelvin === "number") {
                  data.color_temp_kelvin = action.colorTempKelvin;
                }
                if (Array.isArray(action.rgbColor)) {
                  data.rgb_color = action.rgbColor;
                }
              }
              return callService(domain, service, data);
            }),
          );
        }
      },
    ).then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [callService, toggleEntity, toggleGroup]);

  useEffect(() => {
    void refreshPortableConfig();
    if (!isTauriRuntime()) {
      return;
    }
    let cancelled = false;

    void getAppVersion()
      .then((ver) => {
        if (!cancelled) setAppVersion(ver);
      })
      .catch(() => {});

    void refreshShortcutStatus();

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

    // Vérification discrète des mises à jour après le démarrage (non bloquante).
    const updateTimer = window.setTimeout(() => {
      if (!cancelled) {
        void checkForUpdates(false);
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(updateTimer);
    };
  }, [refreshPortableConfig, refreshShortcutStatus, connectHa, checkForUpdates]);

  const value = useMemo<AppContextValue>(
    () => ({
      activePage,
      setActivePage,
      searchQuery,
      setSearchQuery,
      appVersion,
      updateState,
      checkForUpdates,
      installAvailableUpdate,
      dismissUpdateBanner,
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
      toggleEntity,
      setLightState,
      toggleFavorite,
      saveGroup,
      deleteGroup,
      toggleGroup,
      setGroupLightState,
      shortcutStatus,
      saveShortcut,
      deleteShortcut,
      toggleShortcutEnabled,
      refreshShortcutStatus,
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
      appVersion,
      updateState,
      checkForUpdates,
      installAvailableUpdate,
      dismissUpdateBanner,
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
      toggleEntity,
      setLightState,
      toggleFavorite,
      saveGroup,
      deleteGroup,
      toggleGroup,
      setGroupLightState,
      shortcutStatus,
      saveShortcut,
      deleteShortcut,
      toggleShortcutEnabled,
      refreshShortcutStatus,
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
