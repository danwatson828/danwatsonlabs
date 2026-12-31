/** A row of buttons where one is on. */
export function Pick<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={p.label}
      className="segments w-fit bg-background max-[359px]:*:px-1.5!"
    >
      {p.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
