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
import {
  clearWallpaper,
  getWallpaperDataUrl,
  pickWallpaperDialog,
} from "../services/appearanceService";
import {
  getPortableConfig,
  hasConfigBackup,
  resetCorruptConfig,
  restoreConfigBackup,
  savePortableConfig as savePortableConfigRaw,
} from "../services/configService";
import {
  callHaService,
  clearHaCredentials,
  getHaCredentialsStatus,
  getHaWsCredentials,
  saveHaCredentials,
} from "../services/haService";
import { HaWebSocketClient } from "../services/haWebSocket";
import {
  updatePaletteSnapshot,
  type PaletteExecutePayload,
} from "../services/paletteService";
import {
  DEFAULT_PC_CONTEXT_CONFIG,
  INITIAL_PC_CONTEXT_SNAPSHOT,
  getPcContextSnapshot,
  setPcContextIdleThreshold,
  type PcContextActivityEntry,
  type PcContextEventPayload,
  type PcContextSnapshot,
} from "../services/pcContextService";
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
  AppearancePreferences,
  AutomationRule,
  CircadianConfig,
  DeviceGroup,
  EnergyConfig,
  PcContextConfig,
  PcContextRule,
  Scene,
  ShortcutBinding,
} from "../types/config";
import type { HaArea, HaCredentialsStatus, HaEntity } from "../types/ha";
import type { HaConnectionStatus } from "../types/navigation";
import {
  DEFAULT_APPEARANCE,
  applyAppearanceToDocument,
  resolveAppearance,
} from "../utils/appearance";
import {
  evaluateAutomationConditions,
  formatCurrentHhMm,
  formatDateMinuteKey,
  shouldTriggerEntityStateTransition,
  type AutomationExecutionLog,
} from "../utils/automationEngine";
import {
  DEFAULT_CIRCADIAN_CONFIG,
  clampKelvinForEntity,
  computeCircadianTarget,
  isLightSignificantlyDifferent,
  resolveCircadianConfig,
} from "../utils/circadianEngine";
import {
  DEFAULT_ENERGY_CONFIG,
  detectForgottenDevices,
  resolveEnergyConfig,
  type ForgottenDeviceAlert,
} from "../utils/energyEngine";
import {
  BREAK_AMBIANCE_LIGHT,
  BREATHING_SIGNAL_STEPS,
  FOCUS_AMBIANCE_LIGHT,
  INDICATOR_BREAK_LIGHT,
  INDICATOR_BUSY_LIGHT,
  INITIAL_FOCUS_SESSION,
  advanceFocusPhase,
  getFocusPreset,
  type FocusPresetId,
  type FocusSessionState,
} from "../utils/focusTimer";
import { getEntityDomain, isEntityActive } from "../utils/haEntities";
import {
  applyMockHaService,
  createMockHomeAssistantDataset,
} from "../utils/mockHomeAssistant";
import { isTauriRuntime } from "../utils/runtime";
import {
  appendActivityLog,
  loadActivityLogFromStorage,
  saveActivityLogToStorage,
  type ActivityLogEntry,
  type ActivityLogInput,
} from "../utils/watchtower";
import { entityStore } from "./entityStore";
import { UiProvider, useUiActions } from "./uiStore";

const DEFAULT_PORTABLE_CONFIG: AetherPortableConfig = {
  schemaVersion: 1,
  homeAssistantUrl: "http://localhost:8123",
  favorites: [],
  hiddenEntities: [],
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

async function persistPortableConfig(
  configLoadedRef: { current: boolean },
  config: AetherPortableConfig,
) {
  if (!configLoadedRef.current) {
    throw new Error(
      "Sauvegarde bloquée : la configuration locale n'a pas pu être chargée. Utilisez le bandeau d'alerte pour réessayer, restaurer la copie (.bak) ou repartir de zéro.",
    );
  }
  return savePortableConfigRaw(config);
}

export interface LightStateUpdate {
  brightness?: number;
  color_temp_kelvin?: number;
  rgb_color?: [number, number, number];
}

interface AppContextValue {
  appVersion: string;
  updateState: UpdateState;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
  dismissUpdateBanner: () => void;
  haStatus: HaConnectionStatus;
  haVersion: string | null;
  haError: string | null;
  mockMode: boolean;
  enableMockMode: () => void;
  disableMockMode: (reconnect?: boolean) => Promise<void>;
  haCredentialsStatus: HaCredentialsStatus;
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
  hideEntity: (entityId: string) => Promise<void>;
  unhideEntity: (entityId: string) => Promise<void>;
  unhideAllEntities: () => Promise<void>;
  saveGroup: (group: DeviceGroup) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  toggleGroup: (groupId: string, forceState?: "on" | "off") => Promise<void>;
  setGroupLightState: (
    groupId: string,
    update: LightStateUpdate,
  ) => Promise<void>;
  saveScene: (scene: Scene) => Promise<void>;
  deleteScene: (sceneId: string) => Promise<void>;
  runScene: (sceneId: string) => Promise<void>;
  saveAutomation: (rule: AutomationRule) => Promise<void>;
  deleteAutomation: (ruleId: string) => Promise<void>;
  toggleAutomationEnabled: (ruleId: string, enabled: boolean) => Promise<void>;
  runAutomationRule: (ruleId: string, manual?: boolean) => Promise<void>;
  automationLogs: AutomationExecutionLog[];
  shortcutStatus: ShortcutSyncReport;
  saveShortcut: (shortcut: ShortcutBinding) => Promise<void>;
  deleteShortcut: (shortcutId: string) => Promise<void>;
  toggleShortcutEnabled: (shortcutId: string, enabled: boolean) => Promise<void>;
  refreshShortcutStatus: () => Promise<void>;
  pcContext: PcContextSnapshot;
  pcContextActivity: PcContextActivityEntry[];
  updatePcContextSettings: (
    patch: Partial<Pick<PcContextConfig, "enabled" | "idleThresholdMinutes">>,
  ) => Promise<void>;
  savePcContextRule: (rule: PcContextRule) => Promise<void>;
  deletePcContextRule: (ruleId: string) => Promise<void>;
  togglePcContextRule: (ruleId: string, enabled: boolean) => Promise<void>;
  wallpaperDataUrl: string | null;
  updateAppearance: (patch: Partial<AppearancePreferences>) => void;
  pickWallpaper: () => Promise<void>;
  removeWallpaper: () => Promise<void>;
  resetAppearance: () => Promise<void>;
  circadianPauses: Record<string, number>;
  updateCircadianConfig: (patch: Partial<CircadianConfig>) => Promise<void>;
  applyCircadianNow: () => Promise<void>;
  resumeCircadianEntity: (entityId: string) => void;
  forgottenAlerts: ForgottenDeviceAlert[];
  updateEnergyConfig: (patch: Partial<EnergyConfig>) => Promise<void>;
  toggleVitalEntity: (entityId: string) => Promise<void>;
  focusSession: FocusSessionState;
  selectFocusPreset: (presetId: FocusPresetId) => void;
  updateFocusLights: (
    targetLightIds: string[],
    indicatorLightId: string | null,
  ) => void;
  startFocusSession: () => void;
  pauseFocusSession: () => void;
  resumeFocusSession: () => void;
  stopFocusSession: () => void;
  skipFocusPhase: () => void;
  wsLatencySamples: number[];
  pingHaNow: () => Promise<number | null>;
  activityLogs: ActivityLogEntry[];
  recordActivity: (input: ActivityLogInput) => void;
  clearActivityLogs: () => void;
  portableConfig: AetherPortableConfig;
  setPortableConfig: (config: AetherPortableConfig) => void;
  refreshPortableConfig: () => Promise<void>;
  configLoaded: boolean;
  configLoadError: string | null;
  configBackupAvailable: boolean;
  retryLoadPortableConfig: () => Promise<void>;
  restorePortableConfigBackup: () => Promise<void>;
  resetCorruptPortableConfig: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function AppProviderInner({ children }: { children: ReactNode }) {
  const { pushToast } = useUiActions();
  const [appVersion, setAppVersion] = useState(
    typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0",
  );
  const [updateState, setUpdateState] =
    useState<UpdateState>(INITIAL_UPDATE_STATE);
  const [haStatus, setHaStatus] = useState<HaConnectionStatus>("disconnected");
  const [haVersion, setHaVersion] = useState<string | null>(null);
  const [haError, setHaError] = useState<string | null>(null);
  const [wsLatencySamples, setWsLatencySamples] = useState<number[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(() =>
    loadActivityLogFromStorage(),
  );
  const [mockMode, setMockMode] = useState(false);
  const mockModeRef = useRef(false);
  const [haCredentialsStatus, setHaCredentialsStatus] =
    useState<HaCredentialsStatus>(DEFAULT_HA_CREDS_STATUS);
  const [areas, setAreas] = useState<Record<string, HaArea>>({});
  const [entityAreaMap, setEntityAreaMap] = useState<Record<string, string>>({});
  const [portableConfig, setPortableConfig] = useState<AetherPortableConfig>(
    DEFAULT_PORTABLE_CONFIG,
  );
  const [configLoaded, setConfigLoaded] = useState<boolean>(() => !isTauriRuntime());
  const configLoadedRef = useRef<boolean>(!isTauriRuntime());
  const [configLoadError, setConfigLoadError] = useState<string | null>(null);
  const [configBackupAvailable, setConfigBackupAvailable] = useState<boolean>(false);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutSyncReport>(
    EMPTY_SHORTCUT_REPORT,
  );
  const [pcContext, setPcContext] = useState<PcContextSnapshot>(
    INITIAL_PC_CONTEXT_SNAPSHOT,
  );
  const [pcContextActivity, setPcContextActivity] = useState<
    PcContextActivityEntry[]
  >([]);
  const [automationLogs, setAutomationLogs] = useState<
    AutomationExecutionLog[]
  >([]);
  const [wallpaperDataUrl, setWallpaperDataUrl] = useState<string | null>(null);
  const [circadianPauses, setCircadianPauses] = useState<Record<string, number>>({});
  const [forgottenAlerts, setForgottenAlerts] = useState<ForgottenDeviceAlert[]>([]);
  const [focusSession, setFocusSession] = useState<FocusSessionState>(
    INITIAL_FOCUS_SESSION,
  );
  const focusSessionRef = useRef<FocusSessionState>(INITIAL_FOCUS_SESSION);
  const focusPulseTimersRef = useRef<number[]>([]);
  const circadianPausesRef = useRef<Record<string, number>>({});
  const lastCircadianWriteAtRef = useRef<Record<string, number>>({});
  const lastCircadianTargetRef = useRef<
    Record<string, { kelvin: number; brightness: number }>
  >({});
  const sessionLockedSinceRef = useRef<number | null>(null);
  const forgottenNotifiedRef = useRef(false);

  const appearanceSaveTimerRef = useRef<number | null>(null);
  const lastTimeTriggerRef = useRef<Map<string, string>>(new Map());
  const prevEntityStatesRef = useRef<Record<string, string>>({});
  const executeAutomationRef = useRef<
    ((rule: AutomationRule, triggerLabel: string, ignoreConditions?: boolean) => Promise<void>) | null
  >(null);
  const appStartTriggeredRef = useRef(false);
  const wsClientRef = useRef<HaWebSocketClient | null>(null);
  const portableConfigRef = useRef<AetherPortableConfig>(portableConfig);
  const updateHandleRef = useRef<PendingUpdateHandle | null>(null);
  const pcRuleSnapshotsRef = useRef<
    Map<
      string,
      Array<{
        entityId: string;
        wasOn: boolean;
        brightness?: number;
        rgbColor?: [number, number, number];
        colorTempKelvin?: number;
      }>
    >
  >(new Map());

  useEffect(() => {
    portableConfigRef.current = portableConfig;
    applyAppearanceToDocument(resolveAppearance(portableConfig.appearance));
  }, [portableConfig]);

  useEffect(() => {
    focusSessionRef.current = focusSession;
  }, [focusSession]);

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
    prevEntityStatesRef.current = {};
    setHaStatus("disconnected");
    setHaError(null);
    setWsLatencySamples([]);
  }, []);

  const recordActivity = useCallback((input: ActivityLogInput) => {
    setActivityLogs((prev) => {
      const next = appendActivityLog(prev, input);
      saveActivityLogToStorage(next);
      return next;
    });
  }, []);

  const clearActivityLogs = useCallback(() => {
    setActivityLogs([]);
    saveActivityLogToStorage([]);
  }, []);

  const pingHaNow = useCallback(async (): Promise<number | null> => {
    if (mockModeRef.current) {
      const simulatedMs = 7 + Math.floor(Math.random() * 8);
      setWsLatencySamples((prev) => [...prev.slice(-11), simulatedMs]);
      return simulatedMs;
    }
    const client = wsClientRef.current;
    if (!client) {
      return null;
    }
    try {
      const rtt = await client.ping();
      setWsLatencySamples((prev) => [...prev.slice(-11), rtt]);
      return rtt;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (haStatus !== "connected") {
      return;
    }
    const initialTimer = window.setTimeout(() => {
      void pingHaNow();
    }, 1500);
    const interval = window.setInterval(() => {
      void pingHaNow();
    }, 20_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [haStatus, pingHaNow]);

  const enableMockMode = useCallback(() => {
    if (wsClientRef.current) {
      wsClientRef.current.disconnect();
      wsClientRef.current = null;
    }
    const dataset = createMockHomeAssistantDataset();
    mockModeRef.current = true;
    setMockMode(true);
    const freshStates: Record<string, string> = {};
    for (const [id, ent] of Object.entries(dataset.entities)) {
      freshStates[id] = ent.state;
    }
    prevEntityStatesRef.current = freshStates;
    entityStore.setAll(dataset.entities);
    setAreas(dataset.areas);
    setEntityAreaMap(dataset.entityAreaMap);
    setHaVersion(dataset.version);
    setHaError(null);
    setHaStatus("connected");
    pushToast({
      severity: "info",
      title: "Mode Bac à sable activé",
      description:
        "Parc virtuel Govee, Yeelight, Meross et SwitchBot chargé — aucune commande réelle ne sera envoyée.",
    });
  }, [pushToast]);

  const connectHa = useCallback(async () => {
    if (!isTauriRuntime()) {
      return;
    }
    mockModeRef.current = false;
    setMockMode(false);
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
          // À chaque synchronisation / reconnexion, réinitialiser la mémoire des
          // états serveur sans déclencher de règles sur les changements survenus hors-ligne.
          const freshStates: Record<string, string> = {};
          for (const [id, ent] of Object.entries(data.entities)) {
            freshStates[id] = ent.state;
          }
          prevEntityStatesRef.current = freshStates;
          entityStore.setAll(data.entities);
          setAreas(data.areas);
          setEntityAreaMap(data.entityAreaMap);
        },
        onEntityChanged: (entityId, newState) => {
          const prevState = prevEntityStatesRef.current[entityId];
          if (newState === null) {
            delete prevEntityStatesRef.current[entityId];
            entityStore.removeEntity(entityId);
            return;
          }
          prevEntityStatesRef.current[entityId] = newState.state;
          entityStore.upsertEntity(newState);

          // Ne déclencher les règles `entity_state` que sur des événements réels
          // reçus de Home Assistant (jamais sur les patchs optimistes locaux) et
          // en ignorant les transitions depuis/vers unavailable ou unknown.
          for (const rule of portableConfigRef.current.automations) {
            if (!rule.enabled || rule.trigger.kind !== "entity_state") continue;
            if (rule.trigger.entityId !== entityId) continue;
            if (
              shouldTriggerEntityStateTransition(
                prevState,
                newState.state,
                rule.trigger.toState,
              )
            ) {
              void executeAutomationRef.current?.(
                rule,
                `${entityId} → ${newState.state}`,
              );
            }
          }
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
      configLoadedRef.current = true;
      setConfigLoaded(true);
      setConfigLoadError(null);
      return;
    }
    try {
      const loaded = await getPortableConfig();
      configLoadedRef.current = true;
      setConfigLoaded(true);
      setConfigLoadError(null);
      setConfigBackupAvailable(false);
      setPortableConfig(loaded);
    } catch (err: unknown) {
      configLoadedRef.current = false;
      setConfigLoaded(false);
      const message = String(err);
      setConfigLoadError(message);
      const hasBak = await hasConfigBackup().catch(() => false);
      setConfigBackupAvailable(hasBak);
      pushToast({
        severity: "error",
        title: "Configuration locale illisible",
        description:
          "Les sauvegardes sont bloquées pour protéger votre fichier. Utilisez le bandeau d'alerte pour récupérer votre configuration.",
      });
    }
  }, [pushToast]);

  const retryLoadPortableConfig = useCallback(async () => {
    await refreshPortableConfig();
  }, [refreshPortableConfig]);

  const restorePortableConfigBackup = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const restored = await restoreConfigBackup();
      configLoadedRef.current = true;
      setConfigLoaded(true);
      setConfigLoadError(null);
      setConfigBackupAvailable(false);
      setPortableConfig(restored);
      pushToast({
        severity: "success",
        title: "Copie de secours restaurée",
        description: "La configuration précédente (.bak) a été rechargée.",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Échec de la restauration de la copie",
        description: String(err),
      });
    }
  }, [pushToast]);

  const resetCorruptPortableConfig = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const fresh = await resetCorruptConfig();
      configLoadedRef.current = true;
      setConfigLoaded(true);
      setConfigLoadError(null);
      setConfigBackupAvailable(false);
      setPortableConfig(fresh);
      pushToast({
        severity: "info",
        title: "Configuration réinitialisée",
        description:
          "L'ancien fichier illisible a été mis de côté (.corrupt-*.json) dans AppData.",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de réinitialiser la configuration",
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
    entityStore.clear();
    setAreas({});
    setEntityAreaMap({});
  }, [disconnectHa]);

  const disableMockMode = useCallback(
    async (reconnect = false) => {
      mockModeRef.current = false;
      setMockMode(false);
      setHaVersion(null);
      setHaError(null);
      setHaStatus("disconnected");
      entityStore.clear();
      setAreas({});
      setEntityAreaMap({});
      pushToast({
        severity: "info",
        title: "Mode Bac à sable désactivé",
        description: reconnect
          ? "Reconnexion au serveur Home Assistant réel..."
          : "Le parc virtuel a été fermé.",
      });
      if (reconnect) {
        await connectHa();
      }
    },
    [connectHa, pushToast],
  );

  const callService = useCallback(
    async (
      domain: string,
      service: string,
      serviceData?: Record<string, unknown>,
    ): Promise<unknown> => {
      if (mockModeRef.current) {
        const nextEntities = applyMockHaService(
          entityStore.getSnapshot(),
          domain,
          service,
          serviceData,
        );
        entityStore.setAll(nextEntities);
        return { mocked: true };
      }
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
      const energyCfg = resolveEnergyConfig(portableConfigRef.current.energy);
      if (currentlyActive && energyCfg.vitalEntityIds.includes(entity.entity_id)) {
        recordActivity({
          source: "energy",
          action: "Coupure bloquée (prise vitale)",
          target: entity.attributes.friendly_name ?? entity.entity_id,
          details: entity.entity_id,
          status: "blocked",
        });
        pushToast({
          severity: "warning",
          title: "Prise vitale protégée",
          description:
            "Cet appareil est verrouillé contre la coupure accidentelle. Déverrouillez-le dans le Cockpit Énergie pour l'éteindre.",
        });
        return;
      }
      const service = currentlyActive ? "turn_off" : "turn_on";
      const optimisticState = currentlyActive ? "off" : "on";
      const previous = entityStore.getEntity(entity.entity_id);

      entityStore.patchEntity(entity.entity_id, (cur) => ({
        ...cur,
        state: optimisticState,
      }));

      try {
        await callService(domain, service, { entity_id: entity.entity_id });
        recordActivity({
          source: "ui",
          action: `${domain}.${service}`,
          target: entity.attributes.friendly_name ?? entity.entity_id,
          details: entity.entity_id,
          status: "success",
        });
      } catch (err: unknown) {
        recordActivity({
          source: "ui",
          action: `${domain}.${service}`,
          target: entity.attributes.friendly_name ?? entity.entity_id,
          details: String(err),
          status: "error",
        });
        if (previous) {
          entityStore.upsertEntity(previous);
        }
      }
    },
    [callService, pushToast, recordActivity],
  );

  const pauseCircadianForEntities = useCallback(
    (entityIds: string[]) => {
      const cfg = resolveCircadianConfig(portableConfigRef.current.circadian);
      if (!cfg.enabled || cfg.entityIds.length === 0) {
        return;
      }
      const managed = entityIds.filter((id) => cfg.entityIds.includes(id));
      if (managed.length === 0) {
        return;
      }
      const untilMs = Date.now() + cfg.manualOverrideMinutes * 60_000;
      const nextPauses = { ...circadianPausesRef.current };
      let newlyPaused = false;
      for (const id of managed) {
        if (!nextPauses[id] || nextPauses[id] <= Date.now()) {
          newlyPaused = true;
        }
        nextPauses[id] = untilMs;
      }
      circadianPausesRef.current = nextPauses;
      setCircadianPauses(nextPauses);
      if (newlyPaused) {
        pushToast({
          severity: "info",
          title: "Rythme Solaire mis en pause",
          description: `Modification manuelle détectée — reprise automatique dans ${cfg.manualOverrideMinutes} min.`,
        });
      }
    },
    [pushToast],
  );

  const resumeCircadianEntity = useCallback((entityId: string) => {
    if (!(entityId in circadianPausesRef.current)) {
      return;
    }
    const nextPauses = { ...circadianPausesRef.current };
    delete nextPauses[entityId];
    circadianPausesRef.current = nextPauses;
    setCircadianPauses(nextPauses);
  }, []);

  const updateCircadianConfig = useCallback(
    async (patch: Partial<CircadianConfig>) => {
      const prevConfig = portableConfigRef.current;
      const merged = resolveCircadianConfig({
        ...(prevConfig.circadian ?? DEFAULT_CIRCADIAN_CONFIG),
        ...patch,
      });
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        circadian: merged,
      };
      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }
      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer le Rythme Solaire",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const applyCircadianTick = useCallback(
    async (force = false) => {
      const cfg = resolveCircadianConfig(portableConfigRef.current.circadian);
      if ((!cfg.enabled && !force) || cfg.entityIds.length === 0) {
        return;
      }
      const snapshot = entityStore.getSnapshot();
      const target = computeCircadianTarget(cfg, snapshot["sun.sun"]);
      const nowMs = Date.now();

      // Nettoyer les pauses expirées
      let pausesChanged = false;
      const nextPauses = { ...circadianPausesRef.current };
      for (const [id, until] of Object.entries(nextPauses)) {
        if (until <= nowMs) {
          delete nextPauses[id];
          pausesChanged = true;
        }
      }
      if (pausesChanged) {
        circadianPausesRef.current = nextPauses;
        setCircadianPauses(nextPauses);
      }

      const calls: Array<Promise<unknown>> = [];
      for (const entityId of cfg.entityIds) {
        if (!force && (nextPauses[entityId] ?? 0) > nowMs) {
          continue;
        }
        const ent = snapshot[entityId];
        if (!ent || ent.state !== "on" || getEntityDomain(entityId) !== "light") {
          continue;
        }
        const clampedKelvin = clampKelvinForEntity(target.colorTempKelvin, ent);
        if (
          !force &&
          !isLightSignificantlyDifferent(ent, clampedKelvin, target.brightness255)
        ) {
          continue;
        }
        lastCircadianWriteAtRef.current[entityId] = nowMs;
        lastCircadianTargetRef.current[entityId] = {
          kelvin: clampedKelvin,
          brightness: target.brightness255,
        };
        calls.push(
          callService("light", "turn_on", {
            entity_id: entityId,
            color_temp_kelvin: clampedKelvin,
            brightness: target.brightness255,
            transition: 3,
          }),
        );
      }

      if (calls.length > 0) {
        await Promise.allSettled(calls);
      }
    },
    [callService],
  );

  const applyCircadianNow = useCallback(async () => {
    circadianPausesRef.current = {};
    setCircadianPauses({});
    await applyCircadianTick(true);
    pushToast({
      severity: "success",
      title: "Rythme Solaire appliqué",
      description: "Les lampes allumées ont été ajustées à la courbe solaire actuelle.",
    });
  }, [applyCircadianTick, pushToast]);

  const updateEnergyConfig = useCallback(
    async (patch: Partial<EnergyConfig>) => {
      const prevConfig = portableConfigRef.current;
      const merged = resolveEnergyConfig({
        ...(prevConfig.energy ?? DEFAULT_ENERGY_CONFIG),
        ...patch,
      });
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        energy: merged,
      };
      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }
      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer la configuration Énergie",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const toggleVitalEntity = useCallback(
    async (entityId: string) => {
      const cur = resolveEnergyConfig(portableConfigRef.current.energy);
      const exists = cur.vitalEntityIds.includes(entityId);
      const nextVitals = exists
        ? cur.vitalEntityIds.filter((id) => id !== entityId)
        : [...cur.vitalEntityIds, entityId];
      await updateEnergyConfig({ vitalEntityIds: nextVitals });
      pushToast({
        severity: "info",
        title: exists ? "Prise déverrouillée" : "Prise vitale protégée",
        description: exists
          ? "La coupure de cet appareil est de nouveau autorisée."
          : "Coupure accidentelle bloquée (clics, groupes et coupe-veille).",
      });
    },
    [updateEnergyConfig, pushToast],
  );

  const clearFocusPulseTimers = useCallback(() => {
    for (const timer of focusPulseTimersRef.current) {
      window.clearTimeout(timer);
    }
    focusPulseTimersRef.current = [];
  }, []);

  const applyFocusPhaseLighting = useCallback(
    (
      phase: "focus" | "break",
      targetLightIds: string[],
      indicatorLightId: string | null,
      withBreathingSignal: boolean,
    ) => {
      clearFocusPulseTimers();

      const applyFinalAmbiance = () => {
        const profile =
          phase === "focus" ? FOCUS_AMBIANCE_LIGHT : BREAK_AMBIANCE_LIGHT;
        for (const id of targetLightIds) {
          void callService("light", "turn_on", {
            entity_id: id,
            brightness: profile.brightness,
            ...(profile.colorTempKelvin !== undefined
              ? { color_temp_kelvin: profile.colorTempKelvin }
              : {}),
            transition: 2,
          }).catch(() => {});
        }
        if (indicatorLightId) {
          const ind =
            phase === "focus" ? INDICATOR_BUSY_LIGHT : INDICATOR_BREAK_LIGHT;
          void callService("light", "turn_on", {
            entity_id: indicatorLightId,
            brightness: ind.brightness,
            ...(ind.rgbColor ? { rgb_color: ind.rgbColor } : {}),
            transition: 1,
          }).catch(() => {});
        }
      };

      if (!withBreathingSignal || (targetLightIds.length === 0 && !indicatorLightId)) {
        applyFinalAmbiance();
        return;
      }

      const pulseIds = Array.from(
        new Set([
          ...targetLightIds,
          ...(indicatorLightId ? [indicatorLightId] : []),
        ]),
      );

      for (const step of BREATHING_SIGNAL_STEPS) {
        const timer = window.setTimeout(() => {
          for (const id of pulseIds) {
            void callService("light", "turn_on", {
              entity_id: id,
              rgb_color: step.rgbColor,
              brightness: step.brightness,
              transition: 1,
            }).catch(() => {});
          }
        }, step.delayMs);
        focusPulseTimersRef.current.push(timer);
      }

      const finalTimer = window.setTimeout(() => {
        applyFinalAmbiance();
      }, 2800);
      focusPulseTimersRef.current.push(finalTimer);
    },
    [callService, clearFocusPulseTimers],
  );

  const selectFocusPreset = useCallback((presetId: FocusPresetId) => {
    const preset = getFocusPreset(presetId);
    setFocusSession((prev) => ({
      ...prev,
      presetId: preset.id,
      focusMinutes: preset.focusMinutes,
      breakMinutes: preset.breakMinutes,
      remainingSeconds:
        prev.phase === "idle" ? preset.focusMinutes * 60 : prev.remainingSeconds,
    }));
  }, []);

  const updateFocusLights = useCallback(
    (targetLightIds: string[], indicatorLightId: string | null) => {
      setFocusSession((prev) => ({
        ...prev,
        targetLightIds,
        indicatorLightId,
      }));
    },
    [],
  );

  const startFocusSession = useCallback(() => {
    const cur = focusSessionRef.current;
    const next: FocusSessionState = {
      ...cur,
      phase: "focus",
      paused: false,
      remainingSeconds: cur.focusMinutes * 60,
    };
    setFocusSession(next);
    applyFocusPhaseLighting(
      "focus",
      next.targetLightIds,
      next.indicatorLightId,
      false,
    );
    recordActivity({
      source: "focus",
      action: `Démarrage Focus (${next.focusMinutes} min)`,
      target:
        next.targetLightIds.length > 0
          ? `${next.targetLightIds.length} lampe(s)`
          : "Minuteur seul",
      status: "success",
    });
    pushToast({
      severity: "success",
      title: `Session Focus démarrée (${next.focusMinutes} min)`,
      description:
        next.targetLightIds.length > 0 || next.indicatorLightId
          ? "Ambiance lumineuse de concentration appliquée."
          : "Sélectionnez des lampes pour coupler l'éclairage au minuteur.",
    });
  }, [applyFocusPhaseLighting, pushToast, recordActivity]);

  const pauseFocusSession = useCallback(() => {
    setFocusSession((prev) =>
      prev.phase === "idle" ? prev : { ...prev, paused: true },
    );
  }, []);

  const resumeFocusSession = useCallback(() => {
    setFocusSession((prev) =>
      prev.phase === "idle" ? prev : { ...prev, paused: false },
    );
  }, []);

  const stopFocusSession = useCallback(() => {
    clearFocusPulseTimers();
    setFocusSession((prev) => ({
      ...prev,
      phase: "idle",
      paused: false,
      remainingSeconds: prev.focusMinutes * 60,
    }));
  }, [clearFocusPulseTimers]);

  const skipFocusPhase = useCallback(() => {
    const cur = focusSessionRef.current;
    if (cur.phase === "idle") return;
    const next = advanceFocusPhase(cur);
    setFocusSession(next);
    const nextPhase = next.phase === "break" ? "break" : "focus";
    applyFocusPhaseLighting(
      nextPhase,
      next.targetLightIds,
      next.indicatorLightId,
      nextPhase === "break",
    );
    recordActivity({
      source: "focus",
      action:
        nextPhase === "break"
          ? `Transition Pause (${next.breakMinutes} min)`
          : `Transition Focus (${next.focusMinutes} min)`,
      target:
        next.targetLightIds.length > 0
          ? `${next.targetLightIds.length} lampe(s)`
          : "Minuteur seul",
      status: "success",
    });
    pushToast({
      severity: "info",
      title:
        nextPhase === "break"
          ? `Pause méritée (${next.breakMinutes} min)`
          : `Nouveau cycle Focus (${next.focusMinutes} min)`,
      description:
        nextPhase === "break"
          ? "Respiration lumineuse douce puis ambiance chaude de pause."
          : "Ambiance neutre de concentration réactivée.",
    });
  }, [applyFocusPhaseLighting, pushToast, recordActivity]);

  const setLightState = useCallback(
    async (entityId: string, update: LightStateUpdate) => {
      pauseCircadianForEntities([entityId]);
      const previous = entityStore.getEntity(entityId);

      entityStore.patchEntity(entityId, (cur) => ({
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
      }));

      try {
        await callService("light", "turn_on", {
          entity_id: entityId,
          ...update,
        });
      } catch {
        if (previous) {
          entityStore.upsertEntity(previous);
        }
      }
    },
    [callService, pauseCircadianForEntities],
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
        await persistPortableConfig(configLoadedRef, nextConfig);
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

  const hideEntity = useCallback(
    async (entityId: string) => {
      const prevConfig = portableConfigRef.current;
      const currentHidden = prevConfig.hiddenEntities ?? [];
      if (currentHidden.includes(entityId)) {
        return;
      }
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        hiddenEntities: [...currentHidden, entityId],
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        pushToast({
          severity: "info",
          title: "Appareil masqué",
          description: "Utilisez le filtre « Masqués » pour le réafficher à tout moment.",
        });
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "info",
          title: "Appareil masqué",
          description: "Utilisez le filtre « Masqués » pour le réafficher à tout moment.",
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de masquer l'appareil",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const unhideEntity = useCallback(
    async (entityId: string) => {
      const prevConfig = portableConfigRef.current;
      const currentHidden = prevConfig.hiddenEntities ?? [];
      if (!currentHidden.includes(entityId)) {
        return;
      }
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        hiddenEntities: currentHidden.filter((id) => id !== entityId),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        pushToast({
          severity: "success",
          title: "Appareil réaffiché",
          description: "L'appareil est de nouveau visible dans le tableau de bord.",
        });
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "success",
          title: "Appareil réaffiché",
          description: "L'appareil est de nouveau visible dans le tableau de bord.",
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de réafficher l'appareil",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const unhideAllEntities = useCallback(async () => {
    const prevConfig = portableConfigRef.current;
    const currentHidden = prevConfig.hiddenEntities ?? [];
    if (currentHidden.length === 0) {
      return;
    }
    const nextConfig: AetherPortableConfig = {
      ...prevConfig,
      hiddenEntities: [],
    };

    setPortableConfig(nextConfig);
    if (!isTauriRuntime()) {
      pushToast({
        severity: "success",
        title: "Tous les appareils ont été réaffichés",
        description: `${currentHidden.length} appareil(s) restauré(s) dans le tableau de bord.`,
      });
      return;
    }

    try {
      await persistPortableConfig(configLoadedRef, nextConfig);
      pushToast({
        severity: "success",
        title: "Tous les appareils ont été réaffichés",
        description: `${currentHidden.length} appareil(s) restauré(s) dans le tableau de bord.`,
      });
    } catch (err: unknown) {
      setPortableConfig(prevConfig);
      pushToast({
        severity: "error",
        title: "Impossible de réafficher les appareils",
        description: String(err),
      });
    }
  }, [pushToast]);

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
        await persistPortableConfig(configLoadedRef, nextConfig);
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
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        groups: prevConfig.groups.filter((g) => g.id !== groupId),
        shortcuts: prevConfig.shortcuts.filter(
          (s) => !(s.actionType === "toggle_group" && s.targetId === groupId),
        ),
        automations: prevConfig.automations.map((rule) => ({
          ...rule,
          actions: rule.actions.filter(
            (a) => !(a.kind === "group_set" && a.targetId === groupId),
          ),
        })),
        pcContext: {
          ...curPc,
          rules: curPc.rules.filter(
            (r) => !(r.targetType === "group" && r.targetId === groupId),
          ),
        },
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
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
        const ent = entityStore.getEntity(id);
        return ent ? isEntityActive(ent) : false;
      });
      const targetState = forceState ?? (anyActive ? "off" : "on");
      const service = targetState === "on" ? "turn_on" : "turn_off";
      const vitalSet = new Set(
        resolveEnergyConfig(portableConfigRef.current.energy).vitalEntityIds,
      );
      const targetEntityIds =
        targetState === "off"
          ? group.entityIds.filter((id) => !vitalSet.has(id))
          : group.entityIds;

      if (targetState === "off" && targetEntityIds.length < group.entityIds.length) {
        pushToast({
          severity: "warning",
          title: "Prise(s) vitale(s) préservée(s)",
          description:
            "Les appareils verrouillés du groupe n'ont pas été éteints.",
        });
      }
      if (targetEntityIds.length === 0) return;

      entityStore.patchEntities(targetEntityIds, (cur) => ({
        ...cur,
        state: targetState,
      }));

      await Promise.allSettled(
        targetEntityIds.map((entityId) =>
          callService(getEntityDomain(entityId), service, {
            entity_id: entityId,
          }),
        ),
      );
    },
    [callService, pushToast],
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
      pauseCircadianForEntities(lightIds);

      entityStore.patchEntities(lightIds, (cur) => ({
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
      }));

      await Promise.allSettled(
        lightIds.map((entityId) =>
          callService("light", "turn_on", {
            entity_id: entityId,
            ...update,
          }),
        ),
      );
    },
    [callService, pauseCircadianForEntities],
  );

  const pushAutomationLog = useCallback(
    (
      ruleId: string,
      ruleName: string,
      triggerLabel: string,
      status: AutomationExecutionLog["status"],
      detail: string,
    ) => {
      const now = new Date();
      const timestamp = now.toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      const id = `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
      setAutomationLogs((prev) => [
        { id, ruleId, ruleName, triggerLabel, status, detail, timestamp },
        ...prev.slice(0, 19),
      ]);
    },
    [],
  );

  const runScene = useCallback(
    async (sceneId: string) => {
      const scene = portableConfigRef.current.scenes.find(
        (s) => s.id === sceneId,
      );
      if (!scene) return;

      await Promise.allSettled(
        scene.actions.map((action) => {
          const domain = getEntityDomain(action.entityId);
          const service = action.state === "on" ? "turn_on" : "turn_off";
          const data: Record<string, unknown> = { entity_id: action.entityId };
          if (action.state === "on" && domain === "light") {
            if (typeof action.brightness === "number") {
              data.brightness = action.brightness;
            }
            if (Array.isArray(action.rgbColor)) {
              data.rgb_color = action.rgbColor;
            } else if (typeof action.colorTempKelvin === "number") {
              data.color_temp_kelvin = action.colorTempKelvin;
            }
          }
          return callService(domain, service, data);
        }),
      );
      recordActivity({
        source: "ui",
        action: "Exécution scène",
        target: scene.name,
        details: `${scene.actions.length} action(s)`,
        status: "success",
      });

      pushToast({
        severity: "success",
        title: `Scène « ${scene.name} » activée`,
        description: `${scene.actions.length} appareil(s) mis à jour.`,
      });
    },
    [callService, pushToast, recordActivity],
  );

  const saveScene = useCallback(
    async (scene: Scene) => {
      const prevConfig = portableConfigRef.current;
      const exists = prevConfig.scenes.some((s) => s.id === scene.id);
      const nextScenes = exists
        ? prevConfig.scenes.map((s) => (s.id === scene.id ? scene : s))
        : [...prevConfig.scenes, scene];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        scenes: nextScenes,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) return;

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "success",
          title: exists ? "Scène mise à jour" : "Scène créée",
          description: `« ${scene.name} » (${scene.actions.length} action(s)) enregistrée.`,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer la scène",
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  const deleteScene = useCallback(
    async (sceneId: string) => {
      const prevConfig = portableConfigRef.current;
      const target = prevConfig.scenes.find((s) => s.id === sceneId);
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        scenes: prevConfig.scenes.filter((s) => s.id !== sceneId),
        shortcuts: prevConfig.shortcuts.filter(
          (s) => !(s.actionType === "run_scene" && s.targetId === sceneId),
        ),
        automations: prevConfig.automations.map((rule) => ({
          ...rule,
          actions: rule.actions.filter(
            (a) => !(a.kind === "run_scene" && a.targetId === sceneId),
          ),
        })),
        pcContext: {
          ...curPc,
          rules: curPc.rules.filter(
            (r) => !(r.targetType === "scene" && r.targetId === sceneId),
          ),
        },
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) return;

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "info",
          title: "Scène supprimée",
          description: target ? `« ${target.name} » a été retirée.` : undefined,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de supprimer la scène",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const executeAutomation = useCallback(
    async (rule: AutomationRule, triggerLabel: string, ignoreConditions = false) => {
      if (
        !ignoreConditions &&
        !evaluateAutomationConditions(rule.conditions, entityStore.getSnapshot())
      ) {
        pushAutomationLog(
          rule.id,
          rule.name,
          triggerLabel,
          "skipped",
          "Conditions non remplies",
        );
        return;
      }

      try {
        for (const action of rule.actions) {
          if (action.kind === "wait") {
            const secs = Math.max(1, Math.min(3600, action.delaySeconds ?? 1));
            await new Promise((resolve) => window.setTimeout(resolve, secs * 1000));
          } else if (action.kind === "entity_set" && action.targetId) {
            const domain = getEntityDomain(action.targetId);
            const service = action.state === "off" ? "turn_off" : "turn_on";
            const data: Record<string, unknown> = { entity_id: action.targetId };
            if (service === "turn_on" && domain === "light") {
              if (typeof action.brightness === "number") {
                data.brightness = action.brightness;
              }
              if (Array.isArray(action.rgbColor)) {
                data.rgb_color = action.rgbColor;
              }
            }
            await callService(domain, service, data);
          } else if (action.kind === "group_set" && action.targetId) {
            await toggleGroup(
              action.targetId,
              action.state === "off" ? "off" : "on",
            );
          } else if (action.kind === "run_scene" && action.targetId) {
            await runScene(action.targetId);
          }
        }
        pushAutomationLog(
          rule.id,
          rule.name,
          triggerLabel,
          "success",
          `${rule.actions.length} action(s) exécutée(s)`,
        );
      } catch (err: unknown) {
        pushAutomationLog(
          rule.id,
          rule.name,
          triggerLabel,
          "error",
          String(err),
        );
      }
    },
    [callService, pushAutomationLog, runScene, toggleGroup],
  );

  const runAutomationRule = useCallback(
    async (ruleId: string, manual = true) => {
      const rule = portableConfigRef.current.automations.find(
        (r) => r.id === ruleId,
      );
      if (!rule) return;
      await executeAutomation(
        rule,
        manual ? "Test manuel" : rule.trigger.kind,
        manual,
      );
      recordActivity({
        source: "automation",
        action: manual ? "Test manuel automatisation" : `Déclencheur ${rule.trigger.kind}`,
        target: rule.name,
        status: "success",
      });
      if (manual) {
        pushToast({
          severity: "success",
          title: `Règle « ${rule.name} » exécutée`,
        });
      }
    },
    [executeAutomation, pushToast, recordActivity],
  );

  const saveAutomation = useCallback(
    async (rule: AutomationRule) => {
      const prevConfig = portableConfigRef.current;
      const exists = prevConfig.automations.some((r) => r.id === rule.id);
      const nextAutomations = exists
        ? prevConfig.automations.map((r) => (r.id === rule.id ? rule : r))
        : [...prevConfig.automations, rule];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        automations: nextAutomations,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) return;

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "success",
          title: exists ? "Règle mise à jour" : "Règle créée",
          description: `« ${rule.name} » enregistrée.`,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer la règle",
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  const deleteAutomation = useCallback(
    async (ruleId: string) => {
      const prevConfig = portableConfigRef.current;
      const target = prevConfig.automations.find((r) => r.id === ruleId);
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        automations: prevConfig.automations.filter((r) => r.id !== ruleId),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) return;

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "info",
          title: "Règle supprimée",
          description: target ? `« ${target.name} » a été retirée.` : undefined,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de supprimer la règle",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const toggleAutomationEnabled = useCallback(
    async (ruleId: string, enabled: boolean) => {
      const prevConfig = portableConfigRef.current;
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        automations: prevConfig.automations.map((r) =>
          r.id === ruleId ? { ...r, enabled } : r,
        ),
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) return;

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de modifier l'état de la règle",
          description: String(err),
        });
      }
    },
    [pushToast],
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
        await persistPortableConfig(configLoadedRef, nextConfig);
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
        await persistPortableConfig(configLoadedRef, nextConfig);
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
        await persistPortableConfig(configLoadedRef, nextConfig);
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

  const pushPcActivity = useCallback((ruleName: string, summary: string) => {
    const now = new Date();
    const timestamp = now.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const id = `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
    setPcContextActivity((prev) => [
      { id, timestamp, ruleName, summary },
      ...prev.slice(0, 14),
    ]);
  }, []);

  const updatePcContextSettings = useCallback(
    async (
      patch: Partial<Pick<PcContextConfig, "enabled" | "idleThresholdMinutes">>,
    ) => {
      const prevConfig = portableConfigRef.current;
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const nextPc: PcContextConfig = {
        ...curPc,
        ...patch,
      };
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        pcContext: nextPc,
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        if (typeof patch.idleThresholdMinutes === "number") {
          await setPcContextIdleThreshold(patch.idleThresholdMinutes);
        }
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer les réglages du pont PC",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const savePcContextRule = useCallback(
    async (rule: PcContextRule) => {
      const prevConfig = portableConfigRef.current;
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const exists = curPc.rules.some((r) => r.id === rule.id);
      const nextRules = exists
        ? curPc.rules.map((r) => (r.id === rule.id ? rule : r))
        : [...curPc.rules, rule];
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        pcContext: {
          ...curPc,
          rules: nextRules,
        },
      };

      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "success",
          title: exists ? "Règle PC mise à jour" : "Règle PC créée",
          description: `« ${rule.name} » enregistrée.`,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible d'enregistrer la règle PC",
          description: String(err),
        });
        throw err;
      }
    },
    [pushToast],
  );

  const deletePcContextRule = useCallback(
    async (ruleId: string) => {
      const prevConfig = portableConfigRef.current;
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const target = curPc.rules.find((r) => r.id === ruleId);
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        pcContext: {
          ...curPc,
          rules: curPc.rules.filter((r) => r.id !== ruleId),
        },
      };

      pcRuleSnapshotsRef.current.delete(ruleId);
      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
        pushToast({
          severity: "info",
          title: "Règle PC supprimée",
          description: target ? `« ${target.name} » a été retirée.` : undefined,
        });
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de supprimer la règle PC",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const togglePcContextRule = useCallback(
    async (ruleId: string, enabled: boolean) => {
      const prevConfig = portableConfigRef.current;
      const curPc = prevConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        pcContext: {
          ...curPc,
          rules: curPc.rules.map((r) =>
            r.id === ruleId ? { ...r, enabled } : r,
          ),
        },
      };

      if (!enabled) {
        pcRuleSnapshotsRef.current.delete(ruleId);
      }
      setPortableConfig(nextConfig);
      if (!isTauriRuntime()) {
        return;
      }

      try {
        await persistPortableConfig(configLoadedRef, nextConfig);
      } catch (err: unknown) {
        setPortableConfig(prevConfig);
        pushToast({
          severity: "error",
          title: "Impossible de modifier la règle PC",
          description: String(err),
        });
      }
    },
    [pushToast],
  );

  const updateAppearance = useCallback(
    (patch: Partial<AppearancePreferences>) => {
      const prevConfig = portableConfigRef.current;
      const current = resolveAppearance(prevConfig.appearance);
      const nextAppearance: AppearancePreferences = resolveAppearance({
        ...current,
        ...patch,
      });
      const nextConfig: AetherPortableConfig = {
        ...prevConfig,
        appearance: nextAppearance,
      };

      setPortableConfig(nextConfig);
      applyAppearanceToDocument(nextAppearance);

      if (!isTauriRuntime()) {
        return;
      }

      if (appearanceSaveTimerRef.current !== null) {
        window.clearTimeout(appearanceSaveTimerRef.current);
      }
      appearanceSaveTimerRef.current = window.setTimeout(() => {
        appearanceSaveTimerRef.current = null;
        void persistPortableConfig(configLoadedRef, portableConfigRef.current).catch(
          (err: unknown) => {
            pushToast({
              severity: "error",
              title: "Impossible d'enregistrer l'apparence",
              description: String(err),
            });
          },
        );
      }, 250);
    },
    [pushToast],
  );

  const pickWallpaper = useCallback(async () => {
    if (!isTauriRuntime()) {
      pushToast({
        severity: "info",
        title: "Disponible dans l'application Windows",
        description:
          "La sélection d'un fond d'écran local nécessite l'application Aether.",
      });
      return;
    }

    try {
      const result = await pickWallpaperDialog();
      if (result.cancelled || !result.dataUrl) {
        return;
      }
      setWallpaperDataUrl(result.dataUrl);
      pushToast({
        severity: "success",
        title: "Fond d'écran appliqué",
        description: result.fileName
          ? `Image « ${result.fileName} » enregistrée dans AppData.`
          : undefined,
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de charger l'image",
        description: String(err),
      });
    }
  }, [pushToast]);

  const removeWallpaper = useCallback(async () => {
    setWallpaperDataUrl(null);
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await clearWallpaper();
      pushToast({
        severity: "info",
        title: "Fond d'écran supprimé",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de supprimer le fond d'écran",
        description: String(err),
      });
    }
  }, [pushToast]);

  const resetAppearance = useCallback(async () => {
    if (appearanceSaveTimerRef.current !== null) {
      window.clearTimeout(appearanceSaveTimerRef.current);
      appearanceSaveTimerRef.current = null;
    }
    const prevConfig = portableConfigRef.current;
    const nextConfig: AetherPortableConfig = {
      ...prevConfig,
      appearance: { ...DEFAULT_APPEARANCE },
    };
    setPortableConfig(nextConfig);
    setWallpaperDataUrl(null);
    applyAppearanceToDocument(DEFAULT_APPEARANCE);

    if (!isTauriRuntime()) {
      return;
    }
    try {
      await clearWallpaper();
      await persistPortableConfig(configLoadedRef, nextConfig);
      pushToast({
        severity: "success",
        title: "Apparence réinitialisée",
        description: "Les réglages par défaut d'Aether ont été restaurés.",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Erreur lors de la réinitialisation",
        description: String(err),
      });
    }
  }, [pushToast]);

  useEffect(() => {
    return () => {
      if (appearanceSaveTimerRef.current !== null) {
        window.clearTimeout(appearanceSaveTimerRef.current);
        appearanceSaveTimerRef.current = null;
      }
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
      recordActivity({
        source: "tray",
        action: payload.actionType,
        target: payload.targetId,
        status: "success",
      });

      if (payload.actionType === "toggle_group") {
        const group = cfg.groups.find((g) => g.id === payload.targetId);
        if (!group || group.entityIds.length === 0) return;
        const anyOn = group.entityIds.some((id) => {
          const ent = entityStore.getEntity(id);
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
  }, [callService, recordActivity]);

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
        recordActivity({
          source: "shortcut",
          action: payload.actionType,
          target: payload.targetId ?? "Fenêtre Aether",
          details: payload.accelerator,
          status: "success",
        });

        if (payload.actionType === "toggle_entity" && payload.targetId) {
          const ent = entityStore.getEntity(payload.targetId);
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
  }, [callService, recordActivity, toggleEntity, toggleGroup]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlistenSnapshot: (() => void) | null = null;
    let unlistenEvent: (() => void) | null = null;
    let active = true;

    const matchesProcess = (
      filter: string | null | undefined,
      processName: string | null | undefined,
    ): boolean => {
      const trimmed = filter?.trim().toLowerCase();
      if (!trimmed) return true;
      if (!processName) return false;
      return processName.toLowerCase() === trimmed;
    };

    const resolveRuleEntityIds = (
      rule: PcContextRule,
      cfg: AetherPortableConfig,
    ): string[] => {
      if (rule.targetType === "entity") {
        return [rule.targetId];
      }
      if (rule.targetType === "group") {
        const grp = cfg.groups.find((g) => g.id === rule.targetId);
        return grp ? grp.entityIds : [];
      }
      return [];
    };

    const triggerRuleStart = (
      rule: PcContextRule,
      cfg: AetherPortableConfig,
      reason: string,
    ) => {
      if (rule.targetType === "scene") {
        const scene = cfg.scenes.find((s) => s.id === rule.targetId);
        if (!scene) return;
        pushPcActivity(rule.name, `${reason} → scène « ${scene.name} »`);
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
        return;
      }

      const entityIds = resolveRuleEntityIds(rule, cfg);
      if (entityIds.length === 0) return;

      if (rule.restoreOnEnd && !pcRuleSnapshotsRef.current.has(rule.id)) {
        const captured = entityIds.map((entityId) => {
          const ent = entityStore.getEntity(entityId);
          const wasOn = ent ? isEntityActive(ent) : false;
          const attrs = ent?.attributes;
          return {
            entityId,
            wasOn,
            brightness:
              typeof attrs?.brightness === "number"
                ? attrs.brightness
                : undefined,
            rgbColor: Array.isArray(attrs?.rgb_color)
              ? ([
                  attrs.rgb_color[0],
                  attrs.rgb_color[1],
                  attrs.rgb_color[2],
                ] as [number, number, number])
              : undefined,
            colorTempKelvin:
              typeof attrs?.color_temp_kelvin === "number"
                ? attrs.color_temp_kelvin
                : undefined,
          };
        });
        pcRuleSnapshotsRef.current.set(rule.id, captured);
      }

      const service = rule.actionState === "on" ? "turn_on" : "turn_off";
      pushPcActivity(
        rule.name,
        `${reason} → ${rule.actionState === "on" ? "Allumer" : "Éteindre"} (${entityIds.length})`,
      );

      void Promise.allSettled(
        entityIds.map((entityId) => {
          const domain = getEntityDomain(entityId);
          const data: Record<string, unknown> = { entity_id: entityId };
          if (service === "turn_on" && domain === "light") {
            if (typeof rule.brightness === "number") {
              data.brightness = rule.brightness;
            }
            if (Array.isArray(rule.rgbColor)) {
              data.rgb_color = rule.rgbColor;
            }
          }
          return callService(domain, service, data);
        }),
      );
    };

    const triggerRuleEnd = (rule: PcContextRule, reason: string) => {
      if (!rule.restoreOnEnd) return;
      const snapshot = pcRuleSnapshotsRef.current.get(rule.id);
      if (!snapshot || snapshot.length === 0) return;
      pcRuleSnapshotsRef.current.delete(rule.id);

      pushPcActivity(
        rule.name,
        `${reason} → restauration snapshot (${snapshot.length})`,
      );

      void Promise.allSettled(
        snapshot.map((entry) => {
          const domain = getEntityDomain(entry.entityId);
          if (!entry.wasOn) {
            return callService(domain, "turn_off", {
              entity_id: entry.entityId,
            });
          }
          const data: Record<string, unknown> = { entity_id: entry.entityId };
          if (domain === "light") {
            if (typeof entry.brightness === "number") {
              data.brightness = entry.brightness;
            }
            if (entry.rgbColor) {
              data.rgb_color = entry.rgbColor;
            } else if (typeof entry.colorTempKelvin === "number") {
              data.color_temp_kelvin = entry.colorTempKelvin;
            }
          }
          return callService(domain, "turn_on", data);
        }),
      );
    };

    void listen<PcContextSnapshot>("aether:pc-context-snapshot", (event) => {
      setPcContext(event.payload);
    }).then((fn) => {
      if (active) unlistenSnapshot = fn;
      else fn();
    });

    void listen<PcContextEventPayload>("aether:pc-context-event", (event) => {
      const payload = event.payload;
      const cfg = portableConfigRef.current;
      recordActivity({
        source: "pc_context",
        action: `Événement PC (${payload.event})`,
        target: payload.snapshot.foregroundProcess ?? "Système Windows",
        status: "success",
      });

      // Déclenche aussi les règles d'automatisation de type `pc_event`.
      for (const autoRule of cfg.automations) {
        if (
          autoRule.enabled &&
          autoRule.trigger.kind === "pc_event" &&
          autoRule.trigger.event === payload.event
        ) {
          void executeAutomation(autoRule, `PC : ${payload.event}`);
        }
      }

      const pcCfg = cfg.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
      if (!pcCfg.enabled) return;

      for (const rule of pcCfg.rules) {
        if (!rule.enabled) continue;

        if (
          rule.trigger === "session_locked" &&
          payload.event === "session_locked"
        ) {
          triggerRuleStart(rule, cfg, "Session verrouillée");
        } else if (
          rule.trigger === "session_locked" &&
          payload.event === "session_unlocked"
        ) {
          triggerRuleEnd(rule, "Session déverrouillée");
        } else if (rule.trigger === "idle" && payload.event === "idle_start") {
          triggerRuleStart(rule, cfg, "PC inactif");
        } else if (rule.trigger === "idle" && payload.event === "idle_end") {
          triggerRuleEnd(rule, "Activité reprise");
        } else if (
          rule.trigger === "on_air" &&
          payload.event === "on_air_start"
        ) {
          triggerRuleStart(rule, cfg, "Réunion On-Air démarrée");
        } else if (
          rule.trigger === "on_air" &&
          payload.event === "on_air_end"
        ) {
          triggerRuleEnd(rule, "Réunion On-Air terminée");
        } else if (
          rule.trigger === "fullscreen" &&
          payload.event === "fullscreen_start" &&
          matchesProcess(rule.processFilter, payload.snapshot.foregroundProcess)
        ) {
          triggerRuleStart(rule, cfg, "Plein écran détecté");
        } else if (
          rule.trigger === "fullscreen" &&
          payload.event === "fullscreen_end"
        ) {
          triggerRuleEnd(rule, "Sortie du plein écran");
        } else if (
          rule.trigger === "app_active" &&
          payload.event === "app_changed"
        ) {
          const wasMatch = matchesProcess(
            rule.processFilter,
            payload.previousProcess,
          );
          const isMatch = matchesProcess(
            rule.processFilter,
            payload.snapshot.foregroundProcess,
          );
          if (!wasMatch && isMatch) {
            triggerRuleStart(
              rule,
              cfg,
              `${payload.snapshot.foregroundProcess ?? "App"} au premier plan`,
            );
          } else if (wasMatch && !isMatch) {
            triggerRuleEnd(
              rule,
              `Sortie de ${payload.previousProcess ?? "l'application"}`,
            );
          }
        }
      }
    }).then((fn) => {
      if (active) unlistenEvent = fn;
      else fn();
    });

    return () => {
      active = false;
      unlistenSnapshot?.();
      unlistenEvent?.();
    };
  }, [callService, executeAutomation, pushPcActivity, recordActivity]);

  // Moteur d'automatisations : déclencheur horaire (HH:MM, vérifié toutes les 15 s).
  useEffect(() => {
    const checkTimeRules = () => {
      const now = new Date();
      const hhmm = formatCurrentHhMm(now);
      const minuteKey = formatDateMinuteKey(now);
      for (const rule of portableConfigRef.current.automations) {
        if (!rule.enabled || rule.trigger.kind !== "time") continue;
        if (rule.trigger.time !== hhmm) continue;
        if (lastTimeTriggerRef.current.get(rule.id) === minuteKey) continue;
        lastTimeTriggerRef.current.set(rule.id, minuteKey);
        void executeAutomation(rule, `Horaire (${hhmm})`);
      }
    };

    checkTimeRules();
    const timer = window.setInterval(checkTimeRules, 15_000);
    return () => window.clearInterval(timer);
  }, [executeAutomation]);

  // Maintient la référence à jour pour le callback WebSocket `onEntityChanged`
  // afin que les règles `entity_state` ne réagissent qu'aux événements serveur HA.
  useEffect(() => {
    executeAutomationRef.current = executeAutomation;
  }, [executeAutomation]);

  // Boucle d'éclairage circadien adaptatif (toutes les 60 s) + détection de
  // modification manuelle externe sur les lampes suivies.
  useEffect(() => {
    if (haStatus !== "connected") {
      return;
    }
    const cfg = resolveCircadianConfig(portableConfig.circadian);
    if (!cfg.enabled || cfg.entityIds.length === 0) {
      return;
    }

    void applyCircadianTick(false);
    const interval = window.setInterval(() => {
      void applyCircadianTick(false);
    }, 60_000);

    const unsubscribe = entityStore.subscribeAll(() => {
      const nowMs = Date.now();
      const snapshot = entityStore.getSnapshot();
      const manuallyChanged: string[] = [];

      for (const entityId of cfg.entityIds) {
        const lastWrite = lastCircadianWriteAtRef.current[entityId] ?? 0;
        if (nowMs - lastWrite < 5_000) {
          continue;
        }
        const lastTarget = lastCircadianTargetRef.current[entityId];
        const ent = snapshot[entityId];
        if (!lastTarget || !ent || ent.state !== "on") {
          continue;
        }
        if (
          isLightSignificantlyDifferent(
            ent,
            lastTarget.kelvin,
            lastTarget.brightness,
          )
        ) {
          manuallyChanged.push(entityId);
        }
      }

      if (manuallyChanged.length > 0) {
        pauseCircadianForEntities(manuallyChanged);
      }
    });

    return () => {
      window.clearInterval(interval);
      unsubscribe();
    };
  }, [
    haStatus,
    portableConfig.circadian,
    applyCircadianTick,
    pauseCircadianForEntities,
  ]);

  // Surveillance coupe-veille : détecte les appareils énergivores oubliés
  // lorsque la session Windows reste verrouillée au-delà du seuil configuré.
  // Attend `haStatus === "connected"` (post-resynchronisation) pour ne jamais agir sur un état périmé.
  useEffect(() => {
    if (!pcContext.sessionLocked) {
      sessionLockedSinceRef.current = null;
      forgottenNotifiedRef.current = false;
      setForgottenAlerts([]);
      return;
    }

    if (haStatus !== "connected") {
      return;
    }

    if (sessionLockedSinceRef.current === null) {
      sessionLockedSinceRef.current = Date.now();
    }

    const checkForgotten = () => {
      if (sessionLockedSinceRef.current === null) return;
      const lockedMin = (Date.now() - sessionLockedSinceRef.current) / 60_000;
      const energyCfg = resolveEnergyConfig(portableConfigRef.current.energy);
      const alerts = detectForgottenDevices(
        entityStore.getSnapshot(),
        energyCfg,
        lockedMin,
      );
      setForgottenAlerts(alerts);

      if (alerts.length > 0 && !forgottenNotifiedRef.current) {
        forgottenNotifiedRef.current = true;
        const summary = alerts
          .map((a) => `${a.sensorName} (${a.watts} W)`)
          .join(", ");
        pushToast({
          severity: "warning",
          title: "Appareil oublié sous tension détecté",
          description: `Session verrouillée depuis ${alerts[0].lockedMinutes} min : ${summary}.`,
          durationMs: 8000,
        });

        if (energyCfg.forgottenAutoCutoff) {
          const vitalSet = new Set(energyCfg.vitalEntityIds);
          const switchesToCut = Object.values(entityStore.getSnapshot()).filter(
            (e) =>
              getEntityDomain(e.entity_id) === "switch" &&
              e.state === "on" &&
              !vitalSet.has(e.entity_id),
          );
          if (switchesToCut.length > 0) {
            void Promise.allSettled(
              switchesToCut.map((sw) =>
                callService("switch", "turn_off", { entity_id: sw.entity_id }),
              ),
            );
          }
        }
      }
    };

    checkForgotten();
    const timer = window.setInterval(checkForgotten, 60_000);
    return () => window.clearInterval(timer);
  }, [haStatus, pcContext.sessionLocked, callService, pushToast]);

  // Tick seconde par seconde du minuteur Focus / Pomodoro Domotique.
  useEffect(() => {
    if (focusSession.phase === "idle" || focusSession.paused) {
      return;
    }
    const timer = window.setInterval(() => {
      const cur = focusSessionRef.current;
      if (cur.phase === "idle" || cur.paused) return;
      if (cur.remainingSeconds > 1) {
        setFocusSession((prev) => ({
          ...prev,
          remainingSeconds: Math.max(0, prev.remainingSeconds - 1),
        }));
      } else {
        const next = advanceFocusPhase(cur);
        setFocusSession(next);
        const nextPhase = next.phase === "break" ? "break" : "focus";
        applyFocusPhaseLighting(
          nextPhase,
          next.targetLightIds,
          next.indicatorLightId,
          nextPhase === "break",
        );
        pushToast({
          severity: "success",
          title:
            nextPhase === "break"
              ? `Session Focus terminée ! Pause de ${next.breakMinutes} min`
              : `Pause terminée — reprise Focus (${next.focusMinutes} min)`,
          description:
            nextPhase === "break"
              ? "Signal lumineux ambré/émeraude puis bascule vers l'ambiance chaude."
              : "Retour à l'éclairage de concentration.",
          durationMs: 6500,
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    focusSession.phase,
    focusSession.paused,
    applyFocusPhaseLighting,
    pushToast,
  ]);

  // Moteur d'automatisations : déclencheur au démarrage d'Aether (une fois HA connecté).
  useEffect(() => {
    if (haStatus !== "connected" || appStartTriggeredRef.current) {
      return;
    }
    appStartTriggeredRef.current = true;
    for (const rule of portableConfigRef.current.automations) {
      if (rule.enabled && rule.trigger.kind === "app_start") {
        void executeAutomation(rule, "Démarrage d'Aether");
      }
    }
  }, [haStatus, executeAutomation]);

  // Synchronise les entités, groupes et scènes vers la fenêtre overlay de la Palette de commandes
  // avec debounce léger lors des rafales WebSocket.
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let timer: number | null = null;
    const syncSnapshot = () => {
      void updatePaletteSnapshot({
        entities: entityStore.getSnapshot(),
        groups: portableConfig.groups,
        scenes: portableConfig.scenes,
        haStatus,
      }).catch(() => {});
    };

    syncSnapshot();
    const unsubscribe = entityStore.subscribeAll(() => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        timer = null;
        syncSnapshot();
      }, 150);
    });

    return () => {
      unsubscribe();
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [portableConfig.groups, portableConfig.scenes, haStatus]);

  // Exécute les actions envoyées par la Palette de commandes globale (Alt+Espace).
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let active = true;
    let unlisten: (() => void) | null = null;

    void listen<PaletteExecutePayload>("aether:palette-execute", (event) => {
      const payload = event.payload;
      const cfg = portableConfigRef.current;
      recordActivity({
        source: "palette",
        action: payload.kind,
        target: payload.targetId ?? "Commande palette",
        status: "success",
      });

      if (payload.kind === "entity_toggle" && payload.targetId) {
        const ent = entityStore.getEntity(payload.targetId);
        if (ent) {
          void toggleEntity(ent);
        } else {
          void callService(getEntityDomain(payload.targetId), "toggle", {
            entity_id: payload.targetId,
          });
        }
      } else if (payload.kind === "entity_set" && payload.targetId) {
        const domain = getEntityDomain(payload.targetId);
        if (payload.state === "off") {
          void callService(domain, "turn_off", { entity_id: payload.targetId });
        } else if (
          domain === "light" &&
          (payload.brightness !== undefined ||
            payload.colorTempKelvin !== undefined ||
            payload.rgbColor !== undefined)
        ) {
          void setLightState(payload.targetId, {
            ...(payload.brightness !== undefined
              ? { brightness: payload.brightness }
              : {}),
            ...(payload.colorTempKelvin !== undefined
              ? { color_temp_kelvin: payload.colorTempKelvin }
              : {}),
            ...(payload.rgbColor !== undefined
              ? { rgb_color: payload.rgbColor }
              : {}),
          });
        } else {
          void callService(domain, "turn_on", { entity_id: payload.targetId });
        }
      } else if (payload.kind === "group_toggle" && payload.targetId) {
        void toggleGroup(payload.targetId);
      } else if (payload.kind === "group_set" && payload.targetId) {
        if (payload.state === "off") {
          void toggleGroup(payload.targetId, "off");
        } else if (
          payload.brightness !== undefined ||
          payload.colorTempKelvin !== undefined ||
          payload.rgbColor !== undefined
        ) {
          void setGroupLightState(payload.targetId, {
            ...(payload.brightness !== undefined
              ? { brightness: payload.brightness }
              : {}),
            ...(payload.colorTempKelvin !== undefined
              ? { color_temp_kelvin: payload.colorTempKelvin }
              : {}),
            ...(payload.rgbColor !== undefined
              ? { rgb_color: payload.rgbColor }
              : {}),
          });
        } else {
          void toggleGroup(payload.targetId, "on");
        }
      } else if (payload.kind === "run_scene" && payload.targetId) {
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
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [callService, recordActivity, setGroupLightState, setLightState, toggleEntity, toggleGroup]);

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

    void getPcContextSnapshot()
      .then((snap) => {
        if (!cancelled) setPcContext(snap);
      })
      .catch(() => {});

    void getWallpaperDataUrl()
      .then((url) => {
        if (!cancelled) setWallpaperDataUrl(url);
      })
      .catch(() => {});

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
      appVersion,
      updateState,
      checkForUpdates,
      installAvailableUpdate,
      dismissUpdateBanner,
      haStatus,
      haVersion,
      haError,
      mockMode,
      enableMockMode,
      disableMockMode,
      haCredentialsStatus,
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
      hideEntity,
      unhideEntity,
      unhideAllEntities,
      saveGroup,
      deleteGroup,
      toggleGroup,
      setGroupLightState,
      saveScene,
      deleteScene,
      runScene,
      saveAutomation,
      deleteAutomation,
      toggleAutomationEnabled,
      runAutomationRule,
      automationLogs,
      shortcutStatus,
      saveShortcut,
      deleteShortcut,
      toggleShortcutEnabled,
      refreshShortcutStatus,
      pcContext,
      pcContextActivity,
      updatePcContextSettings,
      savePcContextRule,
      deletePcContextRule,
      togglePcContextRule,
      wallpaperDataUrl,
      updateAppearance,
      pickWallpaper,
      removeWallpaper,
      resetAppearance,
      circadianPauses,
      updateCircadianConfig,
      applyCircadianNow,
      resumeCircadianEntity,
      forgottenAlerts,
      updateEnergyConfig,
      toggleVitalEntity,
      focusSession,
      selectFocusPreset,
      updateFocusLights,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      stopFocusSession,
      skipFocusPhase,
      wsLatencySamples,
      pingHaNow,
      activityLogs,
      recordActivity,
      clearActivityLogs,
      portableConfig,
      setPortableConfig,
      refreshPortableConfig,
      configLoaded,
      configLoadError,
      configBackupAvailable,
      retryLoadPortableConfig,
      restorePortableConfigBackup,
      resetCorruptPortableConfig,
    }),
    [
      appVersion,
      updateState,
      checkForUpdates,
      installAvailableUpdate,
      dismissUpdateBanner,
      haStatus,
      haVersion,
      haError,
      mockMode,
      enableMockMode,
      disableMockMode,
      haCredentialsStatus,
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
      hideEntity,
      unhideEntity,
      unhideAllEntities,
      saveGroup,
      deleteGroup,
      toggleGroup,
      setGroupLightState,
      saveScene,
      deleteScene,
      runScene,
      saveAutomation,
      deleteAutomation,
      toggleAutomationEnabled,
      runAutomationRule,
      automationLogs,
      shortcutStatus,
      saveShortcut,
      deleteShortcut,
      toggleShortcutEnabled,
      refreshShortcutStatus,
      pcContext,
      pcContextActivity,
      updatePcContextSettings,
      savePcContextRule,
      deletePcContextRule,
      togglePcContextRule,
      wallpaperDataUrl,
      updateAppearance,
      pickWallpaper,
      removeWallpaper,
      resetAppearance,
      circadianPauses,
      updateCircadianConfig,
      applyCircadianNow,
      resumeCircadianEntity,
      forgottenAlerts,
      updateEnergyConfig,
      toggleVitalEntity,
      focusSession,
      selectFocusPreset,
      updateFocusLights,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      stopFocusSession,
      skipFocusPhase,
      wsLatencySamples,
      pingHaNow,
      activityLogs,
      recordActivity,
      clearActivityLogs,
      portableConfig,
      refreshPortableConfig,
      configLoaded,
      configLoadError,
      configBackupAvailable,
      retryLoadPortableConfig,
      restorePortableConfigBackup,
      resetCorruptPortableConfig,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function AppProvider({ children }: { children: ReactNode }) {
  return (
    <UiProvider>
      <AppProviderInner>{children}</AppProviderInner>
    </UiProvider>
  );
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useAppStore doit être utilisé à l'intérieur d'un AppProvider.");
  }
  return ctx;
}
