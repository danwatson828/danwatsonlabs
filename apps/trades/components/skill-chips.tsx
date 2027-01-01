import { SKILL_LABEL, strengthsOf, type Skill } from "@/lib/fit-player";
import type { PlayerCard } from "@/lib/league";

/** A player's standout skills. Filled chips are skills his team ranks low in. */
export function SkillChips({ card, needs }: { card: PlayerCard; needs: readonly Skill[] }) {
  const strong = strengthsOf(card);
  if (!card.skills) return <span className="text-muted-foreground">No past NBA seasons</span>;
  if (!strong.length) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="flex gap-1 sm:flex-wrap">
      {strong.map((k) => (
        <span
          key={k}
          title={needs.includes(k) ? `${SKILL_LABEL[k].tip} A team need.` : SKILL_LABEL[k].tip}
          className={`chip ${needs.includes(k) ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-ink"}`}
        >
          {SKILL_LABEL[k].short}
        </span>
      ))}
    </span>
  );
}
