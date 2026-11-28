import { Server } from "lucide-react";
import { ConfigBackupSection } from "../components/ConfigBackupSection";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function SettingsPage() {
  const { portableConfig, haStatus } = useAppStore();

  return (
    <>
      <Card
        title="Serveur Home Assistant"
        subtitle="Le formulaire complet de connexion WebSocket/REST et le stockage local sécurisé du jeton seront branchés sur cette section."
        action={
          <StatusBadge
            tone={haStatus === "connected" ? "success" : "danger"}
            dot
          >
            {haStatus === "connected" ? "Connecté" : "Déconnecté"}
          </StatusBadge>
        }
      >
        <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
          <Server className="h-4 w-4 shrink-0 text-sky-400" />
          <div className="min-w-0">
            <p className="text-xs text-slate-400">URL configurée</p>
            <p className="truncate font-mono text-sm text-slate-100">
              {portableConfig.homeAssistantUrl || "http://localhost:8123"}
            </p>
          </div>
        </div>
      </Card>

      <ConfigBackupSection />
    </>
  );
}
