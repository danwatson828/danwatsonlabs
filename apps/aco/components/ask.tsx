"use client";

import { Button } from "@dwl/ui/components/button";
import { KeyEntry } from "@dwl/ui/components/key-entry";
import { getUserKey, userKeyHeaders } from "@dwl/ui/lib/user-key";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { firstShown, get, post, types, type Questions, type Reply } from "@/lib/ask";
import { Answer } from "./answer";
import { useQuery } from "./use-query";

type Loaded<T> = { at: string; data: T } | { at: string; error: string };
const words = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** GETs, keeping the last result until the next one arrives. A null path loads nothing. */
function useGet<T>(api: string, path: string | null): Loaded<T> | null {
  const [state, setState] = useState<Loaded<T> | null>(null);
  useEffect(() => {
    if (path === null) return;
    const stop = new AbortController();
    get<T>(api, path, stop.signal).then(
      (data) => setState({ at: path, data }),
      (e: unknown) => {
        if (!stop.signal.aborted) setState({ at: path, error: words(e) });
      },
    );
    return () => stop.abort();
  }, [api, path]);
  return state !== null && state.at === path ? state : null;
}

const CHIP =
  "rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground";

export function Ask({ api }: { api: string }) {
  const list = useGet<Questions>(api, "/v1/aco/questions");
  if (list === null) return <p className="mt-10">Loading questions…</p>;
  if ("error" in list) {
    return (
      <p role="alert" className="mt-10 font-semibold text-low">
        {list.error}
      </p>
    );
  }
  return <Asking api={api} {...list.data} />;
}

function Asking({ api, live, max_calls, questions }: Questions & { api: string }) {
  const [query, update] = useQuery();
  const answer = useRef<HTMLDivElement>(null);
  const [mine, setMine] = useState<Reply | null>(null);
  const shown = firstShown(questions, query.get("q"));
  const kinds = types(questions);
  const kind = kinds.find((k) => k.key === query.get("type"))?.key ?? shown?.type;
  const recorded = useGet<Reply>(api, shown && !mine ? `/v1/aco/questions/${shown.id}` : null);
  // On a phone the answer sits below the list, so bring it into view.
  const reveal = () => {
    const top = answer.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.6) answer.current?.scrollIntoView();
  };
  const pick = (q: string) => {
    setMine(null);
    update({ q, type: null });
    reveal();
  };
  const show = (r: Reply) => {
    setMine(r);
    reveal();
  };

  return (
    <div className="mt-10">
      {live && <Own api={api} maxCalls={max_calls} onReply={show} />}

      <div className="grid gap-10 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section>
          <h2 className="font-serif text-2xl text-ink">
            {questions.length ? "Recorded questions" : "No recorded answers yet"}
          </h2>
          {questions.length === 0 ? (
            <p className="mt-2 text-sm">
              Recorded answers come only from real runs, and none has been made yet.
              {live ? " You can ask your own question above." : ""}
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm">Real answers, replayed. No key needed.</p>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Kind of question">
                {kinds.map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    aria-pressed={k.key === kind}
                    onClick={() => update({ type: k.key })}
                    className={CHIP}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <ul className="mt-4 border-t">
                {questions
                  .filter((q) => q.type === kind)
                  .map((q) => (
                    <li key={q.id} className="border-b">
                      <button
                        type="button"
                        aria-pressed={!mine && q.id === shown?.id}
                        onClick={() => pick(q.id)}
                        className="w-full py-3 text-left text-sm hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:font-semibold aria-pressed:text-accent"
                      >
                        {q.question}
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </section>

        <div ref={answer} className="min-w-0 scroll-mt-6" aria-live="polite">
          {mine ? (
            <Answer reply={mine} />
          ) : recorded === null ? (
            shown && <p>Loading the answer…</p>
          ) : "error" in recorded ? (
            <p role="alert" className="font-semibold text-low">
              {recorded.error}
            </p>
          ) : (
            <Answer reply={recorded.data} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The visitor's own question, on their own key. */
function Own({
  api,
  maxCalls,
  onReply,
}: {
  api: string;
  maxCalls: number;
  onReply: (r: Reply) => void;
}) {
  const [question, setQuestion] = useState("");
  // Only ever rendered in the browser, after the questions load.
  const [hadKey] = useState(() => getUserKey() !== null);
  const [ready, setReady] = useState(hadKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => () => stop.current?.abort(), []);

  async function ask(e: FormEvent) {
    e.preventDefault();
    stop.current = new AbortController();
    setBusy(true);
    setError(null);
    try {
      onReply(
        await post<Reply>(api, "/v1/aco/ask", { question }, userKeyHeaders(), stop.current.signal),
      );
    } catch (e) {
      setError(words(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mb-12 rounded-card border p-5 md:px-8" open={hadKey}>
      <summary className="cursor-pointer font-semibold text-accent">
        Ask your own question, with your own key
      </summary>
      <p className="mt-4 max-w-2xl text-sm">
        Live questions run on your Anthropic key and are billed to you. One question can take up to{" "}
        {maxCalls} calls to Claude.
      </p>
      <div className="mt-5 max-w-xl">
        <KeyEntry onChange={setReady} />
      </div>
      <form onSubmit={ask} className="mt-5">
        <label htmlFor="question" className="text-sm font-medium text-ink">
          Your question
        </label>
        <textarea
          id="question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Suppose nursing-facility stays were 10% lower. What would A1001's PY2025 net savings be?"
          className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <Button type="submit" size="sm" disabled={busy || !ready || question.trim().length < 3}>
            {busy ? "Working…" : "Ask"}
          </Button>
          <p role="status" className="text-sm">
            {busy
              ? "Claude is using the tools. This can take a minute or more."
              : ready
                ? ""
                : "Add a key to ask."}
          </p>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-low">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
