import { useState } from "react";
import {
  ArrowRight,
  Keyboard,
  Layers,
  Lightbulb,
  PlugZap,
  Star,
  Zap,
} from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { Slider } from "../components/ui/Slider";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function DashboardPage() {
  const { setActivePage, portableConfig, haStatus, searchQuery, pushToast } =
    useAppStore();
  const [previewBrightness, setPreviewBrightness] = useState(75);
  const [guideOpen, setGuideOpen] = useState(false);

  const summaryCards = [
    {
      label: "Favoris épinglés",
      value: portableConfig.favorites.length,
      icon: Star,
      accent: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
    {
      label: "Groupes actifs",
      value: portableConfig.groups.length,
      icon: Layers,
      accent: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    },
    {
      label: "Scènes & Logiques",
      value: portableConfig.scenes.length + portableConfig.automations.length,
      icon: Zap,
      accent: "text-violet-400 bg-violet-500/10 border-violet-500/20",
    },
    {
      label: "Raccourcis globaux",
      value: portableConfig.shortcuts.length,
      icon: Keyboard,
      accent: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {summaryCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-400">
                    {item.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-50">
                    {item.value}
                  </p>
                </div>
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border ${item.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {searchQuery.trim() !== "" && (
        <Card className="border-sky-500/30 bg-sky-500/5 p-4">
          <p className="text-sm text-sky-200">
            Filtre actif :{" "}
            <span className="font-semibold">« {searchQuery} »</span> — les
            appareils Home Assistant filtrés apparaîtront ici dès la connexion
            active.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title="Connexion à Home Assistant"
          subtitle="Reliez Aether à votre instance Home Assistant locale pour piloter toutes vos marques (Govee, Tuya/Smart Life, Yeelight, Meross, SmartThings, SwitchBot)."
          action={
            <StatusBadge
              tone={haStatus === "connected" ? "success" : "warning"}
              dot
            >
              {haStatus === "connected" ? "Prêt" : "En attente"}
            </StatusBadge>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300">
              <div className="flex items-center gap-2 font-medium text-slate-100">
                <PlugZap className="h-4 w-4 text-sky-400" />
                <span>Instance configurée</span>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {portableConfig.homeAssistantUrl || "http://localhost:8123"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                onClick={() => setActivePage("settings")}
                leftIcon={<ArrowRight className="h-4 w-4" />}
              >
                Ouvrir les paramètres
              </Button>
              <Button variant="secondary" onClick={() => setGuideOpen(true)}>
                Guide rapide
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title="Aperçu du contrôle lumière"
          subtitle="Composants interactifs prêts pour vos ampoules"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <Lightbulb className="h-4 w-4 text-amber-400" />
                <span className="text-sm font-medium text-slate-200">
                  Éclairage bureau
                </span>
              </div>
              <StatusBadge tone="info">Démo</StatusBadge>
            </div>

            <Slider
              id="demo-brightness"
              label="Luminosité"
              value={previewBrightness}
              onChange={setPreviewBrightness}
            />

            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                pushToast({
                  severity: "info",
                  title: "Notification Aether",
                  description: `Luminosité de démonstration réglée à ${previewBrightness} %.`,
                })
              }
            >
              Tester une notification
            </Button>
          </div>
        </Card>
      </div>

      <Modal
        open={guideOpen}
        title="Démarrer avec Aether"
        subtitle="3 étapes pour centraliser tous vos appareils"
        onClose={() => setGuideOpen(false)}
        footer={
          <Button variant="primary" onClick={() => setGuideOpen(false)}>
            Compris
          </Button>
        }
      >
        <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-300">
          <li>
            Lancez la stack Docker Home Assistant (
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-sky-300">
              http://localhost:8123
            </code>
            ) et connectez vos intégrations.
          </li>
          <li>
            Générez un <strong>jeton d&apos;accès longue durée</strong> depuis
            votre profil Home Assistant et renseignez-le dans les Paramètres.
          </li>
          <li>
            Créez vos <strong>groupes multi-marques</strong>, vos{" "}
            <strong>scènes / logiques</strong> et vos{" "}
            <strong>raccourcis clavier globaux</strong>.
          </li>
        </ol>
      </Modal>
    </>
  );
}
