/** Page opener: a short title, one line on what the page does, and any fine print. */
export function PageHeader({
  title,
  lead,
  note,
  context,
}: {
  title: React.ReactNode;
  lead: React.ReactNode;
  note?: React.ReactNode;
  /** A small line above the title, like the team's conference and division. */
  context?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3">
      {context && <p className="text-footer text-muted-foreground">{context}</p>}
      <h1 className="font-serif text-title text-ink">{title}</h1>
      <p className="max-w-2xl text-lead text-body">{lead}</p>
      {note && <p className="max-w-2xl text-footer text-muted-foreground">{note}</p>}
    </header>
  );
}
