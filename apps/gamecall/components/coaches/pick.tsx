/** A row of buttons where one is on. */
export function Pick<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={p.label} className="flex w-fit rounded-lg bg-slot p-1">
      {p.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
          className={`min-h-10 rounded-md px-2.5 text-sm font-semibold sm:px-3 transition active:scale-95 ${p.value === value ? "bg-accent text-accent-foreground" : "text-ink hover:bg-slot-stripe"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
