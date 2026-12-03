import { useState } from "react";
import { Download, ShieldCheck, Upload } from "lucide-react";
import { exportConfigDialog, importConfigDialog } from "../services/configService";
import { useAppStore } from "../stores/appStore";
import { useUiActions } from "../stores/uiStore";
import type { AetherPortableConfig } from "../types/config";
import { isTauriRuntime } from "../utils/runtime";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { StatusBadge } from "./ui/StatusBadge";

interface ConfigBackupSectionProps {
  onConfigImported?: (config: AetherPortableConfig) => void;
}

export function ConfigBackupSection({
  onConfigImported,
}: ConfigBackupSectionProps) {
  const { pushToast } = useUiActions();
  const { portableConfig, setPortableConfig } = useAppStore();
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const inBrowserFallback = !isTauriRuntime();

  async function handleExport() {
    setBusy("export");
    try {
      const result = await exportConfigDialog(portableConfig);
      if (result.cancelled) {
        pushToast({ severity: "info", title: "Export annulé" });
        return;
      }
      pushToast({
        severity: "success",
        title: "Configuration exportée",
        description: `Fichier enregistré (${result.filePath ?? "JSON"}) sans aucun jeton Home Assistant.`,
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Échec de l'export",
        description: String(err),
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleImport() {
    setBusy("import");
    try {
      const result = await importConfigDialog();
      if (result.cancelled) {
        pushToast({ severity: "info", title: "Import annulé" });
        return;
      }
      if (result.config) {
        setPortableConfig(result.config);
        onConfigImported?.(result.config);
      }
      const s = result.summary;
      const details = s
        ? `${s.groupsCount} groupe(s), ${s.scenesCount} scène(s), ${s.automationsCount} logique(s), ${s.shortcutsCount} raccourci(s), ${s.favoritesCount} favori(s).`
        : "Configuration restaurée.";
      pushToast({
        severity: "success",
        title: "Configuration importée",
        description: details,
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Échec de l'import",
        description: String(err),
      });
    } finally {
      setBusy(null);
    }
  }

  const stats = [
    { label: "Favoris", value: portableConfig.favorites.length },
    { label: "Groupes", value: portableConfig.groups.length },
    { label: "Scènes", value: portableConfig.scenes.length },
    { label: "Logiques", value: portableConfig.automations.length },
    { label: "Raccourcis", value: portableConfig.shortcuts.length },
  ];

  return (
    <Card
      title="Sauvegarde portable (Export / Import)"
      subtitle="Sauvegardez ou restaurez vos groupes, scènes, logiques, favoris et raccourcis au format JSON."
      action={
        <div className="flex items-center gap-2">
          {inBrowserFallback && (
            <StatusBadge tone="warning">Mode navigateur</StatusBadge>
          )}
          <StatusBadge tone="info">
            Schéma v{portableConfig.schemaVersion}
          </StatusBadge>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3"
            >
              <div className="text-xl font-bold text-slate-50">{stat.value}</div>
              <div className="mt-0.5 text-xs text-slate-400">{stat.label}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              disabled={busy !== null}
              onClick={handleExport}
              leftIcon={<Download className="h-4 w-4" />}
            >
              {busy === "export"
                ? "Export en cours..."
                : "Exporter la configuration"}
            </Button>
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={handleImport}
              leftIcon={<Upload className="h-4 w-4" />}
            >
              {busy === "import"
                ? "Import en cours..."
                : "Importer une configuration"}
            </Button>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Jeton Home Assistant exclu par sécurité</span>
          </div>
        </div>
      </div>
    </Card>
  );
}
