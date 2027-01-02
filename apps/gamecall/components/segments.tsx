/** A short list of choices, one of them on. */
export function Segments<T extends number | string>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={p.label} className="segments max-sm:w-full">
      {p.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
          className="px-3 max-sm:flex-1"
        >
          {text}
        </button>
      ))}
    </div>
  );
}
