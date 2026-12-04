/** A finding first: the title says it, the intro explains it, and how it was tested folds away. */
export function Section({
  id,
  toc,
  title,
  intro,
  method,
  source,
  children,
}: {
  id?: string;
  /** A short name for the page's section menu. Sections without one aren't listed. */
  toc?: string;
  title: string;
  intro?: React.ReactNode;
  /** The technical detail a careful reader wants, closed by default. */
  method?: React.ReactNode;
  source?: string;
  children: React.ReactNode;
}) {
  const anchor =
    id ??
    toc
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return (
    <section id={anchor} data-toc={toc} className="mt-14 scroll-mt-32">
      <h2 className="max-w-3xl font-serif text-heading text-ink">{title}</h2>
      {intro && <p className="mt-2 max-w-3xl">{intro}</p>}
      <div className="mt-5">{children}</div>
      {method && (
        <details className="mt-4 max-w-3xl">
          <summary className="cursor-pointer text-footer font-semibold text-accent">
            How this was tested
          </summary>
          <div className="mt-2 space-y-2 text-footer text-muted-foreground">{method}</div>
        </details>
      )}
      {source && <p className="mt-3 text-footer text-subtle">Source: {source}</p>}
    </section>
  );
}
