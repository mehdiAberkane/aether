import {
  Bed,
  Gamepad2,
  Home,
  Lamp,
  Layers,
  Monitor,
  Sofa,
  Sparkles,
  Tv,
  Utensils,
  type LucideIcon,
} from "lucide-react";

export interface GroupIconOption {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const GROUP_ICON_OPTIONS: GroupIconOption[] = [
  { id: "layers", label: "Groupe", icon: Layers },
  { id: "lamp", label: "Lumières", icon: Lamp },
  { id: "monitor", label: "Bureau", icon: Monitor },
  { id: "sofa", label: "Salon", icon: Sofa },
  { id: "bed", label: "Chambre", icon: Bed },
  { id: "gamepad", label: "Gaming", icon: Gamepad2 },
  { id: "tv", label: "Cinéma", icon: Tv },
  { id: "utensils", label: "Cuisine", icon: Utensils },
  { id: "sparkles", label: "Ambiance", icon: Sparkles },
  { id: "home", label: "Maison", icon: Home },
];

export const GROUP_COLOR_OPTIONS = [
  "#38bdf8",
  "#818cf8",
  "#a855f7",
  "#ec4899",
  "#f43f5e",
  "#f59e0b",
  "#10b981",
  "#14b8a6",
] as const;

export function GroupIcon({
  iconId,
  className = "h-4 w-4",
}: {
  iconId?: string | null;
  className?: string;
}) {
  const found = GROUP_ICON_OPTIONS.find((opt) => opt.id === iconId);
  const Icon = found ? found.icon : Layers;
  return <Icon className={className} />;
}

export function generateGroupId(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `grp-${slug || "custom"}-${suffix}`;
}
