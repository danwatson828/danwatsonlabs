import { Button } from "@dwl/ui/components/button";
import { contact } from "@/content/site";

/** Email, LinkedIn and GitHub as buttons. Closes Home and About. */
export function ContactLinks() {
  const { email, linkedin, github } = contact.links;
  return (
    <div className="flex flex-wrap gap-3.5">
      <Button asChild>
        <a href={email.href}>{email.label}</a>
      </Button>
      {[linkedin, github].map((link) => (
        <Button key={link.href} asChild variant="secondary">
          <a href={link.href}>
            {link.label}
            <span aria-hidden="true">{link.arrow}</span>
          </a>
        </Button>
      ))}
    </div>
  );
}
