"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent, type PointerEvent } from "react";
import {
  against,
  halfSpan,
  MARKET_LABELS,
  place,
  ratiosOf,
  type LocalMarket,
  type MarketKey,
  type Ratios,
} from "@/lib/market";
import { useWidth } from "./use-width";

const HEIGHT = 300;
const PAD = { left: 54, right: 10, top: 12, bottom: 42 };
const TICKS = [0.2, 0.33, 0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const tick = (t: number) => {
  const n = Math.round((t - 1) * 100);
  return n === 0 ? "Typical" : `${n > 0 ? "+" : "−"}${Math.abs(n)}%`;
};
const HALO = { paintOrder: "stroke" } as const;

/** The dot marked in every panel, and the panel that names it. */
type Hover = { id: string; panel: MarketKey } | null;

interface Props extends Pick<LocalMarket, "ids" | "names" | "rates" | "keys" | "marketYear"> {
  id: string;
  year: number;
}

/** One panel a measure: the ACO's rate up, its counties' rate across, both against typical. */
export function MarketPanels({ keys, ...rest }: Props) {
  const [hover, setHover] = useState<Hover>(null);
  return (
    <div
      className={`grid gap-x-8 gap-y-12 ${keys.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}
    >
      {keys.map((key) => (
        <Panel key={key} measure={key} {...rest} hover={hover} setHover={setHover} />
      ))}
    </div>
  );
}

function Panel({
  measure,
  ids,
  names,
  rates,
  id,
  year,
  marketYear,
  hover,
  setHover,
}: Omit<Props, "keys"> & {
  measure: MarketKey;
  hover: Hover;
  setHover: (hover: Hover) => void;
}) {
  const router = useRouter();
  const [ref, width] = useWidth<HTMLDivElement>(340);

  const plot = useMemo(() => {
    const dots = ratiosOf({ ids, names, rates }, measure);
    const mine = dots.find((d) => d.id === id)!;
    const [hx, hy] = [
      halfSpan(
        dots.map((d) => d.market),
        mine.market,
      ),
      halfSpan(
        dots.map((d) => d.aco),
        mine.aco,
      ),
    ];
    // -1 to 1, typical at 0.
    const along = (r: number, half: number) => Math.min(1, Math.max(-1, Math.log(r) / half));
    // Rounded: Math.log can differ in the last digits between the server and the browser,
    // and an unrounded coordinate would then fail hydration.
    const px = (v: number) => Math.round(v * 100) / 100;
    const x = (r: number) =>
      px(PAD.left + ((along(r, hx) + 1) / 2) * (width - PAD.left - PAD.right));
    const y = (r: number) =>
      px(PAD.top + ((1 - along(r, hy)) / 2) * (HEIGHT - PAD.top - PAD.bottom));
    // Outward from typical, so it keeps its label and the rest give way.
    const inside = (half: number, at: (r: number) => number, room: number) =>
      [TICKS.filter((t) => t > 1), TICKS.filter((t) => t < 1).reverse()].reduce<number[]>(
        (kept, side) => {
          let last = 1;
          for (const t of side)
            if (Math.abs(Math.log(t)) < half * 0.94 && Math.abs(at(t) - at(last)) >= room) {
              kept.push(t);
              last = t;
            }
          return kept;
        },
        [1],
      );
    return {
      dots,
      x,
      y,
      xTicks: inside(hx, x, 50),
      yTicks: inside(hy, y, 20),
    };
  }, [ids, names, rates, measure, width, id]);

  const me = plot.dots.find((d) => d.id === id)!;
  const hit = hover ? plot.dots.find((d) => d.id === hover.id) : undefined;
  const over = hover?.panel === measure;
  const bottom = HEIGHT - PAD.bottom;
  const right = width - PAD.right;

  const nearest = (e: MouseEvent<SVGSVGElement>): Hover => {
    const box = e.currentTarget.getBoundingClientRect();
    let best: string | null = null;
    let distance = 14 ** 2;
    for (const p of plot.dots) {
      const d =
        (plot.x(p.market) - (e.clientX - box.left)) ** 2 +
        (plot.y(p.aco) - (e.clientY - box.top)) ** 2;
      if (d < distance) [best, distance] = [p.id, d];
    }
    return best === null ? null : { id: best, panel: measure };
  };
  const leave = (e: PointerEvent) => e.pointerType !== "touch" && setHover(null);
  // A mouse opens what it has already named. A first tap names; a second opens.
  const click = (e: MouseEvent<SVGSVGElement>) => {
    const found = nearest(e);
    const touch = (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch";
    if (found && found.id !== id && (!touch || (over && found.id === hover.id)))
      router.push(`/aco/${found.id}/${year}/area`);
    else setHover(found);
  };

  const inA = width < 360 ? "" : "in a ";
  const corner = (text: string, atRight: boolean, atTop: boolean) => (
    <text
      x={atRight ? right - 4 : PAD.left + 6}
      y={atTop ? PAD.top + 14 : bottom - 8}
      textAnchor={atRight ? "end" : "start"}
      strokeWidth={4}
      style={HALO}
      className="fill-muted-foreground stroke-background text-[12px]"
    >
      {text}
    </text>
  );

  return (
    <figure className="min-w-0">
      <figcaption>
        <h3 className="text-link font-semibold text-muted-foreground">{MARKET_LABELS[measure]}</h3>
        <p className="mt-1 font-serif text-card-title text-ink">{place(me)}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <Reading name="This ACO" ratio={me.aco} mark="rounded-full bg-accent" />
          <Reading
            name={`Its counties${marketYear === year ? "" : `, ${marketYear}`}`}
            ratio={me.market}
            mark="rotate-45 bg-ink"
          />
        </dl>
      </figcaption>
      <div ref={ref} className="relative mt-4 w-full min-w-0 overflow-x-clip select-none">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${MARKET_LABELS[measure]}, ${plot.dots.length} ACOs, PY${year}. This ACO is ${against(me.aco)} for an ACO. Its counties, ${marketYear}, are ${against(me.market)} for ACOs' counties.`}
          className={`absolute top-0 left-0 ${over && hover.id !== id ? "cursor-pointer" : ""}`}
          onPointerMove={(e) => e.pointerType !== "touch" && setHover(nearest(e))}
          onPointerLeave={leave}
          onClick={click}
        >
          {plot.yTicks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={right}
                y1={plot.y(t)}
                y2={plot.y(t)}
                className={t === 1 ? "stroke-subtle" : "stroke-border"}
              />
              <text
                x={PAD.left - 8}
                y={plot.y(t) + 4}
                textAnchor="end"
                className="fill-subtle text-[12px] tabular-nums"
              >
                {tick(t)}
              </text>
            </g>
          ))}
          {plot.xTicks.map((t) => (
            <g key={t}>
              <line
                x1={plot.x(t)}
                x2={plot.x(t)}
                y1={PAD.top}
                y2={bottom}
                className={t === 1 ? "stroke-subtle" : "stroke-border"}
              />
              <text
                x={plot.x(t)}
                y={bottom + 18}
                textAnchor="middle"
                className="fill-subtle text-[12px] tabular-nums"
              >
                {tick(t)}
              </text>
            </g>
          ))}
          <text x={right} y={HEIGHT - 5} textAnchor="end" className="fill-subtle text-[12px]">
            {`ACO’s counties, ${marketYear} →`}
          </text>
          <text x={0} y={HEIGHT - 5} className="fill-subtle text-[12px]">
            ↑ ACO
          </text>
          <g className="fill-subtle/35">
            {plot.dots.map((d) =>
              d.id === id || d.id === hover?.id ? null : (
                <circle
                  key={d.id}
                  cx={plot.x(d.market).toFixed(1)}
                  cy={plot.y(d.aco).toFixed(1)}
                  r={3.5}
                />
              ),
            )}
          </g>
          <path
            d={`M${plot.x(me.market)},${bottom}V${plot.y(me.aco)}H${PAD.left}`}
            className="fill-none stroke-accent"
            strokeWidth={1.5}
            strokeDasharray="3 4"
          />
          {corner(`Higher, ${inA}lower area`, false, true)}
          {corner(`Higher, ${inA}higher area`, true, true)}
          {corner(`Lower, ${inA}lower area`, false, false)}
          {corner(`Lower, ${inA}higher area`, true, false)}
          {hit && hit.id !== id && (
            <circle
              cx={plot.x(hit.market)}
              cy={plot.y(hit.aco)}
              r={6}
              strokeWidth={2}
              className="fill-ink stroke-background"
            />
          )}
          <circle
            cx={plot.x(me.market)}
            cy={plot.y(me.aco)}
            r={8}
            strokeWidth={2.5}
            className="fill-accent stroke-background"
          />
        </svg>
        <div style={{ height: HEIGHT }} aria-hidden="true" />
        {hit && over && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 w-60 rounded-md bg-ink px-3 py-2 text-footer text-background shadow"
            style={{
              left: Math.min(Math.max(plot.x(hit.market), 122), width - 122),
              top: plot.y(hit.aco) > 130 ? plot.y(hit.aco) - 14 : plot.y(hit.aco) + 14,
              transform: `translate(-50%, ${plot.y(hit.aco) > 130 ? "-100%" : "0"})`,
            }}
          >
            <span className="block font-semibold">{hit.id === id ? "This ACO" : hit.name}</span>
            <span className="block">ACO: {against(hit.aco)}</span>
            <span className="block">Its counties: {against(hit.market)}</span>
          </div>
        )}
      </div>
    </figure>
  );
}

function Reading({ name, ratio, mark }: { name: string; ratio: Ratios["aco"]; mark: string }) {
  return (
    <>
      <dt className="flex items-center gap-2 text-sm">
        <span className={`size-2.5 ${mark}`} aria-hidden="true" /> {name}
      </dt>
      <dd className="text-sm font-semibold text-ink tabular-nums">{against(ratio)}</dd>
    </>
  );
}
