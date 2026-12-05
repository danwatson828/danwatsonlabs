/** Page opener for the hub: which desk you're at, the job in a few words, then one line of how. */
export function PageHeader({
  kicker,
  title,
  lead,
  note,
}: {
  kicker: string;
  title: string;
  lead: string;
  note?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b pb-8">
      <span className="kicker">{kicker}</span>
      <h1 className="font-serif text-title text-ink">{title}</h1>
      <p className="max-w-2xl text-lead text-body">{lead}</p>
      {note && <p className="max-w-2xl text-footer text-muted-foreground">{note}</p>}
    </header>
  );
}
