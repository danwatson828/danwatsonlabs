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
    "Going for it deep in your own end has rarely been tried.",
    "Since 1999, teams inside their own 20 in a one-score game punted 517 of 530 times on 4th and 1 or 2 in the first three quarters. The case for going rests on how often they convert 3rd and short there, and on how much a punt from there gives up.",
  ],
  [
    "Field goals of 60 yards or longer are probably better than shown.",
    "Teams made 11 of 20 in 2024 and 2025. The model expected about 6.",
  ],
  [
    "Early overtime is shaky.",
    "Today's rules are two seasons old. Until the next score wins, the ranges missed too often in simulated games, so those answers carry a warning and no clear or close label.",
  ],
  [
    "Close games in the last 2:15 are its weakest spot.",
    "It gives a label there only on fourth downs with 1:30 or less left, for a team that's tied, ahead or down 1 to 3. The rest carry a warning.",
  ],
  [
    "It knows teams only by how strong and high-scoring they are.",
    "No injuries, weather, kickers or play calls.",
  ],
  [
    "Regular season only.",
    "Playoff overtime, which can't end in a tie, isn't covered. It uses 2026 rules, with 2025 kickoff results because this season isn't over.",
  ],
];

export function Limits() {
  return (
    <details className="border-t border-ink md:mt-8 md:border-t-3">
      <summary className="py-4 text-section font-extrabold text-ink">
        What the model gets wrong
      </summary>
      <ul className="mt-1 grid gap-x-10 gap-y-4 md:grid-cols-2">
        {LIMITS.map(([claim, why]) => (
          <li key={claim}>
            <strong className="font-semibold text-ink">{claim}</strong> {why}
          </li>
        ))}
      </ul>
    </details>
  );
}
