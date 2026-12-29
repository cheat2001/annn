interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** How the value is written, such as "19 px". */
  display?: string;
  onChange(value: number): void;
}

export function Slider({ label, value, min, max, step, display, onChange }: Props) {
  return (
    <label className="block text-sm">
      <span className="mb-1 flex justify-between">
        {label}
        <span className="text-ink-soft tabular-nums">{display ?? value}</span>
      </span>
      <input
        type="range"
        className="w-full accent-leaf"
        {...{ min, max, step, value }}
        aria-valuetext={display}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </label>
  );
}
