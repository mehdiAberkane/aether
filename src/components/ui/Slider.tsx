import { useId } from "react";

interface SliderProps {
  id?: string;
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

const COMMIT_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export function Slider({
  id,
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "%",
  disabled = false,
  onChange,
  onCommit,
}: SliderProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={inputId} className="font-medium text-slate-300">
            {label}
          </label>
          <span className="font-mono text-slate-400">
            {value}
            {unit}
          </span>
        </div>
      )}
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
        onTouchEnd={(e) => onCommit?.(Number(e.currentTarget.value))}
        onKeyUp={(e) => {
          if (COMMIT_KEYS.has(e.key)) {
            onCommit?.(Number(e.currentTarget.value));
          }
        }}
        className="aether-slider w-full disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </div>
  );
}
