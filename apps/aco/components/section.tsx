export function Section({
  id,
  title,
  intro,
  source,
  children,
}: {
  id?: string;
  title: string;
  intro?: React.ReactNode;
  source?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mt-14 scroll-mt-6">
      <h2 className="font-serif text-heading text-ink">{title}</h2>
      {intro && <p className="mt-2 max-w-3xl">{intro}</p>}
      <div className="mt-5">{children}</div>
      {source && <p className="mt-3 text-footer text-subtle">Source: {source}</p>}
    </section>
  );
}
