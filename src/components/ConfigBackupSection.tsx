import { useEffect, useState } from "react";
import {
  exportConfigDialog,
  getPortableConfig,
  importConfigDialog,
} from "../services/configService";
import type { AetherPortableConfig } from "../types/config";

interface FeedbackState {
  kind: "success" | "error" | "info";
  message: string;
}

interface ConfigBackupSectionProps {
  onConfigImported?: (config: AetherPortableConfig) => void;
}

export function ConfigBackupSection({
  onConfigImported,
}: ConfigBackupSectionProps) {
  const [config, setConfig] = useState<AetherPortableConfig | null>(null);
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  useEffect(() => {
    let active = true;
    getPortableConfig()
      .then((loaded) => {
        if (active) setConfig(loaded);
      })
      .catch((err: unknown) => {
        if (active) {
          setFeedback({
            kind: "error",
            message: `Impossible de charger la configuration locale : ${String(err)}`,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleExport() {
    setBusy("export");
    setFeedback(null);
    try {
      const result = await exportConfigDialog();
      if (result.cancelled) {
        setFeedback({ kind: "info", message: "Export annulé." });
        return;
      }
      setFeedback({
        kind: "success",
        message: `Configuration exportée vers ${result.filePath ?? "le fichier sélectionné"} (jeton Home Assistant exclu).`,
      });
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        message: `Échec de l'export : ${String(err)}`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleImport() {
    setBusy("import");
    setFeedback(null);
    try {
      const result = await importConfigDialog();
      if (result.cancelled) {
        setFeedback({ kind: "info", message: "Import annulé." });
        return;
      }
      if (result.config) {
        setConfig(result.config);
        onConfigImported?.(result.config);
      }
      const s = result.summary;
      const details = s
        ? `${s.groupsCount} groupe(s), ${s.scenesCount} scène(s), ${s.automationsCount} logique(s), ${s.shortcutsCount} raccourci(s), ${s.favoritesCount} favori(s).`
        : "Configuration restaurée.";
      setFeedback({
        kind: "success",
        message: `Import réussi depuis ${result.filePath ?? "le fichier sélectionné"} — ${details}`,
      });
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        message: `Échec de l'import : ${String(err)}`,
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="backup-card" aria-label="Sauvegarde portable de la configuration">
      <div className="backup-header">
        <div>
          <h2>Sauvegarde portable (Export / Import)</h2>
          <p className="backup-subtitle">
            Sauvegardez ou restaurez vos groupes, scènes, logiques, favoris et raccourcis au
            format JSON. Par sécurité, le jeton Home Assistant n&apos;est jamais inclus dans
            l&apos;export.
          </p>
        </div>
        <span className="backup-badge">Schéma v{config?.schemaVersion ?? 1}</span>
      </div>

      {config && (
        <div className="backup-stats">
          <div className="stat-pill">
            <span className="stat-value">{config.favorites.length}</span>
            <span className="stat-label">Favoris</span>
          </div>
          <div className="stat-pill">
            <span className="stat-value">{config.groups.length}</span>
            <span className="stat-label">Groupes</span>
          </div>
          <div className="stat-pill">
            <span className="stat-value">{config.scenes.length}</span>
            <span className="stat-label">Scènes</span>
          </div>
          <div className="stat-pill">
            <span className="stat-value">{config.automations.length}</span>
            <span className="stat-label">Logiques</span>
          </div>
          <div className="stat-pill">
            <span className="stat-value">{config.shortcuts.length}</span>
            <span className="stat-label">Raccourcis</span>
          </div>
        </div>
      )}

      <div className="backup-actions">
        <button
          type="button"
          className="btn-primary"
          disabled={busy !== null}
          onClick={handleExport}
        >
          {busy === "export" ? "Export en cours..." : "Exporter la configuration"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy !== null}
          onClick={handleImport}
        >
          {busy === "import" ? "Import en cours..." : "Importer une configuration"}
        </button>
      </div>

      {feedback && (
        <p className={`backup-feedback backup-feedback--${feedback.kind}`} role="status">
          {feedback.message}
        </p>
      )}
    </section>
  );
}
