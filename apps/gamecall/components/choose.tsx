/** A native select behind plain text, so it opens the phone's own picker. */
export function Choose(p: {
  label: string;
  value: string;
  /** What shows, if it isn't the value itself. */
  text?: string;
  options: [value: string, text: string][];
  onChange: (value: string) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <label
      className={`relative flex min-h-11 w-fit min-w-11 items-center gap-1.5 hover:underline has-focus-visible:outline-3 ${p.className ?? ""}`}
    >
      {p.children}
      <span aria-hidden>{p.text ?? p.value}</span>
      <svg aria-hidden viewBox="0 0 10 6" className="w-2 fill-current">
        <path d="M0 0h10L5 6z" />
      </svg>
      <select
        aria-label={p.label}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        className="absolute inset-0 size-full bg-background text-base text-ink opacity-0"
      >
        {p.options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
