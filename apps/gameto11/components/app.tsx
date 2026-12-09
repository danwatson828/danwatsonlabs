"use client";
/**
 * The whole flow on one page: pick two players → tale of the tape → warm-up → the game →
 * the result. The address bar always holds the link that replays the game on screen.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MODEL_VERSION,
  formatLink,
  fromExport,
  linkVersion,
  matchupConfidence,
  matchupSeed,
  narrate,
  parseLink,
  playGame,
  versionStatus,
  type DataRange,
  type GameLog,
  type IndexEntry,
  type Side,
  type Why,
  type Window,
  type WinProbability,
} from "@dwl/gameto11-engine";
import { matchupKits } from "@/lib/colors";
import { loadIndex, loadLooks, loadPlayer, loadTeams, type IndexFile } from "@/lib/data";
import { lookFor, toLook, type Look } from "@/lib/looks";
import { gapNote } from "@/lib/data-note";
import type { SimMessage, SimRequest, Stage } from "@/lib/messages";
import { matchupNames } from "@/lib/names";
import type { Pick } from "@/lib/pick";
import { takeaway } from "@/lib/scorecard";
import { resolver, type TeamRow } from "@/lib/search";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { listenForTap } from "@/lib/use-sound";
import { GameView } from "./game-view";
import type { StagePlayer } from "./stage";
import { Picker } from "./picker";
import { PlayerCard } from "./player-card";
import { ResultView } from "./result-view";
import { TaleOfTape } from "./tale-of-tape";
import { CheckUp, TipOff, WarmUp } from "./warm-up";

type Phase = "pick" | "warmup" | "game" | "result";
interface Sim {
  key: string;
  wp?: WinProbability;
  why?: Why;
  range?: DataRange;
}

const ZERO: Record<Stage, number> = { lace: 0, stretch: 0, shootaround: 0, film: 0 };
const FEATURED: [string, string][] = [
  ["jordan", "lebron"],
  ["wilt", "shaq"],
  ["curry", "magic"],
  ["scalabrine", "jordan"],
];

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const keyOf = (a: Pick, b: Pick) => `${a.entry.slug}:${a.window}|${b.entry.slug}:${b.window}`;

export function App() {
  const reduced = useReducedMotion();
  // Phones start sound only inside a tap: the first one anywhere (usually "Play") does it.
  useEffect(() => listenForTap(), []);
  const [index, setIndex] = useState<IndexFile | null>(null);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<{ a?: Pick; b?: Pick }>({});
  const [loading, setLoading] = useState<{ a?: string; b?: string }>({});
  const [picking, setPicking] = useState<Side | null>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [progress, setProgress] = useState(ZERO);
  const [sim, setSim] = useState<Sim | null>(null);
  const [log, setLog] = useState<GameLog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareLabel, setShareLabel] = useState("Share");
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  /**
   * The intro, in order: the warm-up bars fill, the tale of the tape comes up row by row, then
   * "Check up!" pops up and docks as a button ("ready"). The game starts on the player's tap
   * ("go") once the numbers are done, so they can look over the matchup first.
   */
  const [intro, setIntro] = useState<"bars" | "tape" | "check" | "ready" | "go">("bars");
  const introDone = useRef(false);
  const simReady = useRef(false);
  const pendingSeed = useRef(0);
  const autoplay = useRef(false);
  /** The seed from a shared link, played once both players load. */
  const seedRef = useRef<number>(0);

  const version = index ? linkVersion(MODEL_VERSION, index.snapshotSha256) : "";
  const { a, b } = picks;
  const names = useMemo(
    () =>
      a && b
        ? matchupNames(a.entry, a.window, b.entry, b.window)
        : { a: a?.entry.name ?? "", b: b?.entry.name ?? "" },
    [a, b],
  );
  const kits = useMemo(
    () => matchupKits(a?.profile[a.window].team?.colors, b?.profile[b.window].team?.colors),
    [a, b],
  );
  const pbp = useMemo(() => (log ? narrate(log, names) : []), [log, names]);
  const lookA = a ? lookFor(a.entry.slug, looks) : null;
  const lookB = b ? lookFor(b.entry.slug, looks) : null;
  const players = useMemo((): Record<Side, StagePlayer> | null => {
    if (!a || !b || !lookA || !lookB) return null;
    const one = (p: Pick, look: Look, i: 0 | 1, name: string): StagePlayer => ({
      slug: p.entry.slug,
      name,
      body: {
        heightIn: p.profile.body.heightIn.v,
        weightLb: p.profile.body.weightLb.v,
        wingspanIn: p.profile.body.wingspanIn.v,
        vertical: p.profile.body.vertical.v,
      },
      look,
      kit: kits[i],
      number: p.profile.jerseyNumber?.v ?? null,
    });
    return { a: one(a, lookA, 0, names.a), b: one(b, lookB, 1, names.b) };
  }, [a, b, lookA, lookB, kits, names]);

  const choose = useCallback((side: Side, entry: IndexEntry, window: Window = "peak") => {
    setLoading((l) => ({ ...l, [side]: entry.name }));
    loadPlayer(entry.slug)
      .then((profile) => setPicks((p) => ({ ...p, [side]: { entry, profile, window } })))
      .catch(() => setError(`Couldn't load ${entry.name}. Try again.`))
      .finally(() => setLoading((l) => ({ ...l, [side]: undefined })));
  }, []);

  // Load the index, then read the link: a full link goes straight to the warm-up.
  useEffect(() => {
    Promise.all([loadIndex(), loadTeams(), loadLooks()])
      .then(([idx, t, lk]) => {
        setIndex(idx);
        setTeams(t);
        setLooks(Object.fromEntries(lk.map((r) => [r.slug, toLook(r)])));
        const resolve = resolver(idx.index);
        const link = parseLink(window.location.search, resolve, randomSeed);
        const bySlug = new Map(idx.index.map((p) => [p.slug, p]));
        const notes: string[] = [];
        if (link.unknown.length) notes.push(`Couldn't find ${link.unknown.join(" or ")}.`);
        if (
          link.a &&
          link.b &&
          versionStatus(link.v, linkVersion(MODEL_VERSION, idx.snapshotSha256)) === "older"
        )
          notes.push(
            "This link is from an older version of the model or data, so the replay may differ from the original.",
          );
        if (notes.length) setNotice(notes.join(" "));
        const ea = link.a ? bySlug.get(link.a) : undefined;
        const eb = link.b ? bySlug.get(link.b) : undefined;
        if (ea && eb) {
          seedRef.current = link.seed;
          autoplay.current = true;
        }
        if (ea) choose("a", ea, link.aw);
        if (eb) choose("b", eb, link.bw);
      })
      .catch(() => setError("The player list didn't load. Refresh to try again."));
    return () => worker.current?.terminate();
  }, [choose]);

  const writeLink = useCallback(
    (x: Pick, y: Pick, seed: number) => {
      const q = formatLink({
        a: x.entry.slug,
        b: y.entry.slug,
        aw: x.window,
        bw: y.window,
        seed,
        v: version,
      });
      window.history.replaceState(null, "", `?${q}`);
    },
    [version],
  );

  const startGame = useCallback(
    (x: Pick, y: Pick, seed: number) => {
      const log = playGame(fromExport(x.profile, x.window), fromExport(y.profile, y.window), seed, {
        dataVersion: index?.dataVersion,
      });
      writeLink(x, y, seed);
      setLog(log);
      setPhase("game");
      window.scrollTo({ top: 0 });
    },
    [index, writeLink],
  );

  const play = useCallback(
    (seed: number) => {
      if (!a || !b || !index) return;
      const key = keyOf(a, b);
      if (sim?.key === key && sim.range) {
        startGame(a, b, seed);
        return;
      }
      const id = ++job.current;
      setIntro("bars");
      introDone.current = false;
      simReady.current = false;
      pendingSeed.current = seed;
      writeLink(a, b, seed);
      setSim({ key });
      setProgress({ ...ZERO, lace: 1 });
      setPhase("warmup");
      window.scrollTo({ top: 0 });
      if (!worker.current)
        worker.current = new Worker(new URL("../lib/sim.worker.ts", import.meta.url), {
          type: "module",
        });
      const req: SimRequest = {
        id,
        a: fromExport(a.profile, a.window),
        b: fromExport(b.profile, b.window),
        seed: matchupSeed({
          modelVersion: MODEL_VERSION,
          dataVersion: index.dataVersion,
          a: { slug: a.entry.slug, window: a.window },
          b: { slug: b.entry.slug, window: b.window },
        }),
      };
      worker.current.onmessage = (ev: MessageEvent<SimMessage>) => {
        const m = ev.data;
        if (m.id !== job.current) return;
        if (m.type === "progress") setProgress((p) => ({ ...p, [m.stage]: m.done }));
        else if (m.type === "wp") setSim((s) => (s && s.key === key ? { ...s, wp: m.wp } : s));
        else if (m.type === "why") setSim((s) => (s && s.key === key ? { ...s, why: m.why } : s));
        else {
          setSim((s) => (s && s.key === key ? { ...s, range: m.range } : s));
          simReady.current = true;
          if (introDone.current) startGame(a, b, seed);
        }
      };
      worker.current.postMessage(req);
    },
    [a, b, index, sim, startGame, writeLink],
  );

  // The intro's steps. Reduced motion skips the row-by-row tape.
  const barsShown = useCallback(
    () => setTimeout(() => setIntro((i) => (i === "bars" ? (reduced ? "check" : "tape") : i)), 300),
    [reduced],
  );
  const tapeShown = useCallback(
    () => setTimeout(() => setIntro((i) => (i === "tape" ? "check" : i)), 500),
    [],
  );
  useEffect(() => {
    if (phase !== "warmup" || intro !== "check") return;
    const t = setTimeout(() => setIntro("ready"), reduced ? 0 : 1400);
    return () => clearTimeout(t);
  }, [phase, intro, reduced]);
  const tipOff = useCallback(() => {
    if (!a || !b) return;
    setIntro("go");
    introDone.current = true;
    if (simReady.current) startGame(a, b, pendingSeed.current);
  }, [a, b, startGame]);

  // A full link plays as soon as both players have loaded.
  useEffect(() => {
    if (autoplay.current && a && b && index) {
      autoplay.current = false;
      play(seedRef.current);
    }
  }, [a, b, index, play]);

  const share = async () => {
    const url = window.location.href;
    const text =
      log && sim?.wp ? takeaway(names, log.final, sim.wp, sim.why ?? null).headline : "Game to 11";
    try {
      if (navigator.share) await navigator.share({ title: "Game to 11", text, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareLabel("Link copied!");
        setTimeout(() => setShareLabel("Share"), 2000);
      }
    } catch {
      /* the share sheet was closed */
    }
  };

  const setWindow = (side: Side, w: Window) =>
    setPicks((p) => (p[side] ? { ...p, [side]: { ...p[side]!, window: w } } : p));

  const notes = useMemo(() => {
    if (!a || !b) return [];
    const xs = [
      gapNote(a.profile, a.window),
      a.entry.slug === b.entry.slug && a.window === b.window ? null : gapNote(b.profile, b.window),
    ];
    return xs.filter((x): x is string => !!x);
  }, [a, b]);

  if (error)
    return <p className="cel mx-auto max-w-md p-4 text-center font-bold text-low">{error}</p>;

  const slot = (side: Side) => {
    const p = picks[side];
    const label = side === "a" ? "Player 1 · ball first" : "Player 2";
    if (p)
      return (
        <PlayerCard
          pick={p}
          kit={kits[side === "a" ? 0 : 1]}
          look={lookFor(p.entry.slug, looks)}
          slotLabel={label}
          onWindow={(w) => setWindow(side, w)}
          onChange={() => setPicking(side)}
        />
      );
    return (
      <button
        type="button"
        onClick={() => setPicking(side)}
        disabled={!index}
        className="cel flex h-full min-h-40 w-full flex-col items-center justify-center gap-1 border-dashed p-4 text-center hover:bg-slot"
      >
        <span className="text-label font-extrabold uppercase text-muted-foreground">{label}</span>
        <span className="font-display text-xl text-ink">
          {loading[side] ? `Loading ${loading[side]}…` : "Pick a player"}
        </span>
        <span className="text-sm">Any player, any era</span>
      </button>
    );
  };

  const sims = sim && a && b && sim.key === keyOf(a, b) ? sim : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-3 pb-10 sm:px-6">
      {notice && (
        <p
          role="status"
          className="rounded-xl border-2 border-ink bg-pop px-3 py-2 text-sm font-semibold text-ink"
        >
          {notice}
        </p>
      )}

      {phase === "pick" && (
        <>
          <div className="pt-2 text-center">
            <h1 className="font-display text-hero text-ink">
              Game to <span className="text-hot [-webkit-text-stroke:2px_var(--ink)]">11</span>
            </h1>
            <p className="mt-2 text-lead font-semibold">
              Any two players. Any era. One basket. Winner&apos;s ball.
            </p>
          </div>
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
            {slot("a")}
            <span
              aria-hidden
              className="self-center justify-self-center font-display text-2xl text-hot [-webkit-text-stroke:1.5px_var(--ink)]"
            >
              VS
            </span>
            {slot("b")}
          </div>
          {a && b ? (
            <>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => play(randomSeed())}
                  className="btn-big text-xl"
                >
                  Play to 11 ▶
                </button>
              </div>
              <TaleOfTape a={a} b={b} kits={kits} names={names} looks={[lookA!, lookB!]} />
            </>
          ) : (
            index && (
              <section aria-labelledby="featured" className="text-center">
                <h2 id="featured" className="font-display text-sm text-ink">
                  Or start an argument
                </h2>
                <ul className="mt-2 flex flex-wrap justify-center gap-2">
                  {FEATURED.map(([x, y]) => {
                    const ex = index.index.find((p) => p.slug === x);
                    const ey = index.index.find((p) => p.slug === y);
                    if (!ex || !ey) return null;
                    return (
                      <li key={`${x}-${y}`}>
                        <button
                          type="button"
                          onClick={() => {
                            choose("a", ex);
                            choose("b", ey);
                          }}
                          className="rounded-full border-2 border-ink bg-panel px-3 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink)] hover:bg-pop"
                        >
                          {matchupNames(ex, "peak", ey, "peak").a} vs.{" "}
                          {matchupNames(ex, "peak", ey, "peak").b}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )
          )}
        </>
      )}

      {phase === "warmup" && a && b && (
        <>
          <WarmUp
            progress={progress}
            names={names}
            reduced={reduced}
            onShown={barsShown}
            onSkip={intro === "bars" || intro === "tape" ? () => setIntro("check") : undefined}
          />
          <TaleOfTape
            a={a}
            b={b}
            kits={kits}
            names={names}
            looks={[lookA!, lookB!]}
            reveal={reduced ? undefined : intro !== "bars"}
            onRevealed={tapeShown}
          />
          {intro === "check" && !reduced && <CheckUp reduced={reduced} />}
          {(intro === "ready" || intro === "go") && (
            <TipOff onGo={tipOff} waiting={intro === "go"} reduced={reduced} />
          )}
        </>
      )}

      {phase === "game" && log && a && b && players && (
        <GameView
          key={log.seed}
          log={log}
          pbp={pbp}
          names={names}
          kits={kits}
          players={players!}
          onDone={() => {
            setPhase("result");
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {phase === "result" && log && a && b && sims?.wp && sims.why && sims.range && (
        <ResultView
          log={log}
          names={names}
          kits={kits}
          wp={sims.wp}
          why={sims.why}
          range={sims.range}
          confidence={matchupConfidence(
            fromExport(a.profile, a.window),
            fromExport(b.profile, b.window),
          )}
          notes={notes}
          onShare={share}
          shareLabel={shareLabel}
          onRunItBack={() => startGame(a, b, randomSeed())}
          onNew={() => {
            setPhase("pick");
            setLog(null);
            window.history.replaceState(null, "", window.location.pathname);
          }}
        />
      )}

      {picking && index && (
        <Picker
          title={picking === "a" ? "Player 1 (ball first)" : "Player 2"}
          index={index.index}
          teams={teams}
          other={picks[picking === "a" ? "b" : "a"]?.entry.slug}
          onClose={() => setPicking(null)}
          onPick={(e) => {
            choose(picking, e);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}
