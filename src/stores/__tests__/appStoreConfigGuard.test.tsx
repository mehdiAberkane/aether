import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../../components/layout/AppShell";
import { AppProvider, useAppStore } from "../appStore";

const mocks = vi.hoisted(() => ({
  getPortableConfig: vi.fn(),
  savePortableConfig: vi.fn(),
  hasConfigBackup: vi.fn(),
  restoreConfigBackup: vi.fn(),
  resetCorruptConfig: vi.fn(),
}));

vi.mock("../../utils/runtime", () => ({
  isTauriRuntime: () => true,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock("../../services/configService", () => ({
  getPortableConfig: mocks.getPortableConfig,
  savePortableConfig: mocks.savePortableConfig,
  hasConfigBackup: mocks.hasConfigBackup,
  restoreConfigBackup: mocks.restoreConfigBackup,
  resetCorruptConfig: mocks.resetCorruptConfig,
}));

vi.mock("../../services/haService", () => ({
  getHaCredentialsStatus: vi.fn(() =>
    Promise.resolve({
      url: "http://localhost:8123",
      hasToken: false,
      tokenPreview: null,
    }),
  ),
  getHaWsCredentials: vi.fn(() => Promise.resolve(null)),
  saveHaCredentials: vi.fn(),
  clearHaCredentials: vi.fn(),
  callHaService: vi.fn(),
}));

vi.mock("../../services/shortcutsService", () => ({
  EMPTY_SHORTCUT_REPORT: { syncedCount: 0, failures: [] },
  getShortcutSyncStatus: vi.fn(() =>
    Promise.resolve({ syncedCount: 0, failures: [] }),
  ),
}));

vi.mock("../../services/pcContextService", () => ({
  DEFAULT_PC_CONTEXT_CONFIG: {
    enabled: false,
    idleThresholdMinutes: 5,
    rules: [],
  },
  INITIAL_PC_CONTEXT_SNAPSHOT: {
    supported: false,
    sessionLocked: false,
    idleSeconds: 0,
    isIdle: false,
    micInUse: false,
    cameraInUse: false,
    onAir: false,
    onAirApps: [],
    isFullscreen: false,
    foregroundProcess: null,
    idleThresholdMinutes: 5,
  },
  getPcContextSnapshot: vi.fn(() =>
    Promise.resolve({
      supported: false,
      sessionLocked: false,
      idleSeconds: 0,
      isIdle: false,
      micInUse: false,
      cameraInUse: false,
      onAir: false,
      onAirApps: [],
      isFullscreen: false,
      foregroundProcess: null,
      idleThresholdMinutes: 5,
    }),
  ),
  setPcContextIdleThreshold: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../services/appearanceService", () => ({
  getWallpaperDataUrl: vi.fn(() => Promise.resolve(null)),
  pickWallpaperDialog: vi.fn(),
  clearWallpaper: vi.fn(),
}));

vi.mock("../../services/paletteService", () => ({
  updatePaletteSnapshot: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../services/updaterService", () => ({
  INITIAL_UPDATE_STATE: {
    status: "idle",
    availableUpdate: null,
    bannerDismissed: false,
    progressPercent: null,
    error: null,
  },
  getAppVersion: vi.fn(() => Promise.resolve("0.5.1")),
  checkForAppUpdate: vi.fn(() => Promise.resolve(null)),
  downloadAndInstallAppUpdate: vi.fn(),
  relaunchApp: vi.fn(),
}));

function FavoriteProbe() {
  const { toggleFavorite, configLoaded, configLoadError } = useAppStore();
  return (
    <div>
      <span data-testid="loaded">{String(configLoaded)}</span>
      <span data-testid="error">{configLoadError ?? ""}</span>
      <button type="button" onClick={() => void toggleFavorite("light.bureau")}>
        toggle-fav
      </button>
    </div>
  );
}

describe("appStore config load failure guard (AET-61)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPortableConfig.mockRejectedValue(
      new Error("Format JSON de configuration invalide : unexpected token"),
    );
    mocks.hasConfigBackup.mockResolvedValue(true);
    mocks.savePortableConfig.mockResolvedValue({
      favoritesCount: 0,
      groupsCount: 0,
      scenesCount: 0,
      automationsCount: 0,
      shortcutsCount: 0,
    });
  });

  afterEach(cleanup);

  it("blocks savePortableConfig on toggleFavorite and displays persistent recovery banner when getPortableConfig fails", async () => {
    render(
      <AppProvider>
        <AppShell>
          <FavoriteProbe />
        </AppShell>
      </AppProvider>,
    );

    // Attendre que l'échec de chargement soit reflété dans l'état durable + bandeau d'alerte
    await waitFor(() => {
      expect(screen.getByTestId("error").textContent).toContain(
        "Format JSON de configuration invalide",
      );
    });
    expect(screen.getByTestId("loaded").textContent).toBe("false");

    const alertBanner = screen.getByRole("alert");
    expect(alertBanner.textContent).toContain("Configuration locale illisible");
    expect(screen.getByText("Réessayer")).toBeTruthy();
    expect(screen.getByText("Restaurer la copie (.bak)")).toBeTruthy();
    expect(screen.getByText("Repartir de zéro")).toBeTruthy();

    // Tenter de modifier un favori : savePortableConfig ne doit JAMAIS être appelé !
    fireEvent.click(screen.getByText("toggle-fav"));
    await waitFor(() => {
      expect(mocks.savePortableConfig).not.toHaveBeenCalled();
    });
    // Le bandeau d'erreur reste visible (état durable, pas un simple toast)
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
