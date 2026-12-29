const LIMITS: [string, string][] = [
  [
    "The ranges are a first version.",
    "Each comes from 50 refits on reshuffled games. We haven't checked that they hold the truth 90% of the time, and they may be too narrow.",
  ],
  [
    "Going for it is probably a little better than shown.",
    "In 2024 and 2025, teams converted 3.1 points more often than the model predicted. That's worth about 0.3 points of win probability.",
  ],
  [
    "Field goals of 60 yards or longer are probably better than shown.",
    "Teams made 11 of 20 in 2024 and 2025. The model expected about 6.",
  ],
  [
    "Close games in the last two minutes are its weakest spot.",
    "A warning shows up when you set one.",
  ],
  [
    "It doesn't know who's playing.",
    "No injuries, weather, kicker or play call. The point spread is all it knows about the teams.",
  ],
  [
    "Regular season only, before overtime.",
    "It uses 2026 rules, with 2025 kickoff results because this season isn't over. It assumes an ordinary-scoring game.",
  ],
];

export function Limits() {
  return (
    <section aria-labelledby="limits" className="mt-10 border-t pt-6">
      <h2 id="limits" className="font-serif text-subheading text-ink">
        What this preview gets wrong
      </h2>
      <ul className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-2">
        {LIMITS.map(([claim, why]) => (
          <li key={claim}>
            <strong className="font-semibold text-ink">{claim}</strong> {why}
          </li>
        ))}
      </ul>
    </section>
  );
}
