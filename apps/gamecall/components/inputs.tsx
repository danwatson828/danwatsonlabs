"use client";

import { scoreText, spotText, strengthText, yards, type Situation } from "@dwl/gamecall-engine";
import { Choice, Clock, Dial } from "./fields";

const TIMEOUTS = [0, 1, 2, 3].map((n) => [n, String(n)] as const);
const PLACE = { home: "home", away: "away", neutral: "neutral field" };
const ROOF = {
  outdoors: "outdoors",
  dome: "dome",
  closed: "roof closed",
  open: "roof open",
};

export function Inputs({
  value: s,
  onChange,
}: {
  value: Situation;
  onChange: (next: Situation) => void;
}) {
  const set = (change: Partial<Situation>) => onChange({ ...s, ...change });
  const spread =
    s.favoredBy === 0 ? "" : ` (${s.favoredBy > 0 ? "−" : "+"}${Math.abs(s.favoredBy)})`;
  return (
    <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
      <Dial
        label="Yards to go"
        value={s.yardsToGo}
        text={s.yardsToGo === s.yardsToGoal ? `Goal (${yards(s.yardsToGo)})` : yards(s.yardsToGo)}
        min={1}
        max={30}
        onChange={(yardsToGo) => set({ yardsToGo })}
      />
      {/* Runs left to right the way the offense is going, so more is closer to scoring. */}
      <Dial
        label="Ball on"
        value={100 - s.yardsToGoal}
        text={spotText(s.yardsToGoal)}
        min={1}
        max={99}
        onChange={(v) => set({ yardsToGoal: 100 - v })}
      />
      <Dial
        label="Score"
        value={s.margin}
        text={scoreText(s.margin)}
        min={-28}
        max={28}
        onChange={(margin) => set({ margin })}
      />
      <Choice
        label="Quarter"
        value={s.quarter}
        options={[
          [1, "1st"],
          [2, "2nd"],
          [3, "3rd"],
          [4, "4th"],
        ]}
        onChange={(quarter) => set({ quarter })}
      />
      <Clock minutes={s.minutes} seconds={s.seconds} onChange={set} />

      <details className="group rounded-lg border">
        <summary className="cursor-pointer rounded-lg px-4 py-3 focus-visible:outline-2 focus-visible:outline-accent">
          <span className="font-semibold text-ink">More about the game</span>
          <span className="block text-sm text-muted-foreground group-open:hidden">
            {strengthText(s.favoredBy)}
            {spread}, {PLACE[s.place]}, {ROOF[s.roof]}, timeouts {s.timeouts} and{" "}
            {s.opponentTimeouts}
            {s.quarter <= 2 &&
              (s.secondHalfKick === "us"
                ? ", you get the ball after halftime"
                : ", they get the ball after halftime")}
          </span>
        </summary>
        <div className="space-y-5 px-4 pt-1 pb-4">
          <Dial
            label="Team strength (point spread)"
            value={s.favoredBy}
            text={`${strengthText(s.favoredBy)}${spread}`}
            min={-17}
            max={17}
            by={0.5}
            onChange={(favoredBy) => set({ favoredBy })}
          />
          <Choice
            label="Your timeouts"
            value={s.timeouts}
            options={TIMEOUTS}
            onChange={(timeouts) => set({ timeouts })}
          />
          <Choice
            label="Their timeouts"
            value={s.opponentTimeouts}
            options={TIMEOUTS}
            onChange={(opponentTimeouts) => set({ opponentTimeouts })}
          />
          {s.quarter <= 2 && (
            <Choice
              label="Who gets the second-half kickoff?"
              value={s.secondHalfKick}
              options={[
                ["us", "You"],
                ["them", "Them"],
              ]}
              onChange={(secondHalfKick) => set({ secondHalfKick })}
            />
          )}
          <Choice
            label="Where"
            value={s.place}
            options={[
              ["home", "Home"],
              ["away", "Away"],
              ["neutral", "Neutral"],
            ]}
            onChange={(place) => set({ place })}
          />
          <Choice
            label="Roof"
            value={s.roof}
            options={[
              ["outdoors", "None"],
              ["dome", "Dome"],
              ["closed", "Closed"],
              ["open", "Open"],
            ]}
            onChange={(roof) => set({ roof })}
          />
        </div>
      </details>
    </form>
  );
}
