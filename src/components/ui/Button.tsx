import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400 active:bg-sky-600 border border-sky-400/60 shadow-sm shadow-sky-500/20",
  secondary:
    "bg-slate-800/90 text-slate-100 font-medium hover:bg-slate-700/90 active:bg-slate-800 border border-slate-700/80 hover:border-slate-600",
  ghost:
    "bg-transparent text-slate-300 font-medium hover:bg-slate-800/70 hover:text-slate-100 border border-transparent",
  danger:
    "bg-rose-500/15 text-rose-300 font-medium hover:bg-rose-500/25 border border-rose-500/35",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-9 px-4 text-sm rounded-lg gap-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  leftIcon,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
      {children}
    </button>
  );
}
