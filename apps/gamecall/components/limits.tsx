const LIMITS: [string, string][] = [
  [
    "Run or pass is an average, not advice.",
    "It's what each call has led to since 2018. Coaches pick plays to fit the defense they see, and we can't see it. Both teams' styles are left out too, so the real doubt is wider than the curves.",
  ],
  [
    "The extra point, two-point and onside rates are league averages.",
    "Onside kicks have few tries under today's rules, so treat that one loosely. Kickoff choices aren't labeled clear or close, because we haven't tested them.",
  ],
  [
    "Few late calls come out clear.",
    "We tested the ranges on simulated seasons where the true odds are known. The model's mistakes were biggest in one-score games with under five minutes left, so its ranges are much wider there.",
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
    "It knows teams only by how strong and high-scoring they are.",
    "No injuries, weather, kickers or play calls.",
  ],
  [
    "Regular season only, before overtime.",
    "It uses 2026 rules, with 2025 kickoff results because this season isn't over.",
  ],
];

export function Limits() {
  return (
    <details className="mt-10 border-t pt-5">
      <summary className="font-display text-section font-semibold text-ink">
        What this preview gets wrong
      </summary>
      <ul className="mt-4 grid gap-x-10 gap-y-4 md:grid-cols-2">
        {LIMITS.map(([claim, why]) => (
          <li key={claim}>
            <strong className="font-semibold text-ink">{claim}</strong> {why}
          </li>
        ))}
      </ul>
    </details>
  );
}
