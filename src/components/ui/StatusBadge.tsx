import type { ReactNode } from "react";

export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

interface StatusBadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  pulse?: boolean;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "bg-emerald-500/12 text-emerald-300 border-emerald-500/30",
  warning: "bg-amber-500/12 text-amber-300 border-amber-500/30",
  danger: "bg-rose-500/12 text-rose-300 border-rose-500/30",
  info: "bg-sky-500/12 text-sky-300 border-sky-500/30",
  neutral: "bg-slate-800/80 text-slate-300 border-slate-700/80",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-emerald-400",
  warning: "bg-amber-400",
  danger: "bg-rose-400",
  info: "bg-sky-400",
  neutral: "bg-slate-400",
};

export function StatusBadge({
  tone = "neutral",
  dot = false,
  pulse = false,
  children,
  className = "",
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && (
        <span className="relative flex h-2 w-2">
          {pulse && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${DOT_CLASSES[tone]}`}
            />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${DOT_CLASSES[tone]}`}
          />
        </span>
      )}
      {children}
    </span>
  );
}
