export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <dt className="order-2 text-link text-muted-foreground">{label}</dt>
      <dd className="order-1 font-serif text-stat text-ink">{value}</dd>
    </div>
  );
}
