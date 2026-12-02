export type FooterLink = { label: string; href: string };

export function Footer({ name, links }: { name: string; links: FooterLink[] }) {
  return (
    <footer className="page-container">
      <div className="flex flex-wrap justify-between gap-3 border-t pt-6 pb-12 text-footer text-muted-foreground">
        <span>{name}</span>
        <ul className="flex gap-5">
          {links.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="underline-offset-4 hover:text-ink hover:underline">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
