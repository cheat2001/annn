interface Props<T extends string> {
  legend: string;
  value: T;
  options: { value: NoInfer<T>; label: string }[];
  onChange(value: NoInfer<T>): void;
}

/** A row of options where exactly one is chosen. */
export function Choice<T extends string>({ legend, value, options, onChange }: Props<T>) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm">{legend}</legend>
      <div className="flex rounded-control border border-line bg-paper p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex-1 rounded-[0.3rem] px-2 py-1.5 text-center text-sm text-ink-soft transition-colors duration-150 ease-calm hover:text-ink has-checked:bg-leaf has-checked:text-on-leaf has-focus-visible:outline-2 has-focus-visible:outline-leaf"
          >
            <input
              type="radio"
              name={legend}
              className="sr-only"
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
