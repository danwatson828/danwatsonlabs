/** Page opener, in the same card as the team pages: a short title, one line on what the page
 * does, and any fine print folded away. */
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
    <header className="panel flex flex-col gap-2 p-3 md:p-4">
      {context && <p className="label">{context}</p>}
      <h1 className="text-title font-semibold text-balance text-ink">{title}</h1>
      <p className="max-w-[70ch] text-lead text-body">{lead}</p>
      {note && (
        <details className="max-w-[80ch] text-footer text-muted-foreground">
          <summary className="w-fit cursor-pointer font-semibold">Where this comes from</summary>
          <p className="pt-1">{note}</p>
        </details>
      )}
    </header>
  );
}
