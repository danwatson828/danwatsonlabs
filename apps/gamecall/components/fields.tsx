"use client";

import { useId } from "react";
import { cn } from "@dwl/ui/lib/utils";

const step = "size-11 shrink-0 rounded-full border border-slot-border text-lead text-ink";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** A number set by dragging or one step at a time, always with its meaning in words. */
export function Dial({
  label,
  value,
  text,
  min,
  max,
  by = 1,
  onChange,
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  by?: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const move = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <span className="font-semibold text-ink" aria-hidden>
          {text}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={cn(step, focus)}
          aria-label={`${label}: less`}
          onClick={() => move(-by)}
        >
          −
        </button>
        <input
          id={id}
          type="range"
          className="dial-range"
          min={min}
          max={max}
          step={by}
          value={value}
          aria-valuetext={text}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <button
          type="button"
          className={cn(step, focus)}
          aria-label={`${label}: more`}
          onClick={() => move(by)}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** One of a few, all visible. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1">{label}</legend>
      <div className="flex gap-1">
        {options.map(([v, text]) => (
          <label
            key={v}
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border border-slot-border px-1 text-center text-sm text-ink has-checked:border-ink has-checked:bg-ink has-checked:font-semibold has-checked:text-background has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={v === value}
              onChange={() => onChange(v)}
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ClockPart({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={2}
      aria-label={label}
      className={cn(
        "h-11 w-14 rounded-md border border-slot-border bg-background text-center text-blurb text-ink tabular-nums",
        focus,
      )}
      value={Number.isNaN(value) ? "" : value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onChange(digits === "" ? Number.NaN : Number(digits));
      }}
    />
  );
}

export function Clock({
  minutes,
  seconds,
  onChange,
}: {
  minutes: number;
  seconds: number;
  onChange: (part: { minutes?: number; seconds?: number }) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1">Time left in the quarter</legend>
      <div className="flex items-center gap-2">
        <ClockPart label="Minutes" value={minutes} onChange={(v) => onChange({ minutes: v })} />
        <span aria-hidden>min</span>
        <ClockPart label="Seconds" value={seconds} onChange={(v) => onChange({ seconds: v })} />
        <span aria-hidden>sec</span>
      </div>
    </fieldset>
  );
}
