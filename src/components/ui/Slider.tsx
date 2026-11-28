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
}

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
}: SliderProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={id} className="font-medium text-slate-300">
            {label}
          </label>
          <span className="font-mono text-slate-400">
            {value}
            {unit}
          </span>
        </div>
      )}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="aether-slider w-full disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </div>
  );
}
