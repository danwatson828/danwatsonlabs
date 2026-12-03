import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  chartOf,
  firstShown,
  get,
  post,
  showValue,
  stepWords,
  types,
  type Listed,
} from "./ask";

const q = (id: string, type: string): Listed => ({ id, type, question: id });

describe("values", () => {
  it.each([
    [0.0485, "fraction", "4.85%"],
    [-0.0485, "fraction", "−4.85%"],
    [99089580.66, "dollars", "$99,089,581"],
    [-22700000, "dollars", "−$22,700,000"],
    [14210, "dollars_per_person_year", "$14,210 per person-year"],
    [252, "per_1000_person_years", "252 per 1,000 person-years"],
    [252.46, "per_1000_person_years", "252.5 per 1,000 person-years"],
    [76.7, "score_0_100", "76.70 of 100"],
    [27.4, "days", "27.4 days"],
    [1, "acos", "1 ACO"],
    [379, "acos", "379 ACOs"],
    [10986934, "people", "10,986,934 people"],
    [10986934, "person_years", "10,986,934 person-years"],
    [3, "place", "Place 3"],
    [1.5, "something_new", "1.5"],
  ])("%s %s", (value, unit, shown) => expect(showValue(value, unit)).toBe(shown));
});

describe("the list", () => {
  it("offers only types that have recordings, what-ifs first", () => {
    const list = [q("a", "refuse"), q("b", "lookup"), q("c", "scenario"), q("d", "lookup")];
    expect(types(list).map((t) => t.key)).toEqual(["scenario", "lookup", "refuse"]);
    expect(types([])).toEqual([]);
  });
  it("keeps a type it has no name for", () => {
    expect(types([q("a", "new_kind")])).toEqual([{ key: "new_kind", label: "new kind" }]);
  });
  it("opens the question in the link, then the first what-if, then anything", () => {
    const list = [q("a", "lookup"), q("b", "scenario")];
    expect(firstShown(list, "a")?.id).toBe("a");
    expect(firstShown(list, "gone")?.id).toBe("b");
    expect(firstShown(list, null)?.id).toBe("b");
    expect(firstShown([q("a", "lookup")], null)?.id).toBe("a");
    expect(firstShown([], null)).toBeUndefined();
  });
});

describe("steps", () => {
  it("says what was asked, without empty arguments", () => {
    expect(
      stepWords({
        name: "rank",
        arguments: { field: "savings_rate", period: "2025", order: "highest", state: null },
        result: {},
      }),
    ).toEqual({ verb: "Ranked", details: ["savings_rate", "2025", "highest"] });
  });
  it("names the levers of a what-if", () => {
    expect(
      stepWords({
        name: "scenario",
        arguments: { aco_id: "A1001", period: "2025", admissions: -0.1 },
        result: {},
      }).details,
    ).toEqual(["A1001", "2025", "admissions −0.1"]);
  });
  it("lists several ACOs and shows a tool it doesn't know", () => {
    expect(
      stepWords({ name: "compare", arguments: { aco_ids: ["A1", "A2"] }, result: {} }).details,
    ).toEqual(["A1, A2"]);
    expect(stepWords({ name: "later", arguments: {}, result: {} }).verb).toBe("later");
  });
});

describe("requests", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number, body: unknown) => {
    const fetched = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetched);
    return fetched;
  };

  it("passes on the API's own words", async () => {
    reply(409, { detail: "Live questions are off here." });
    await expect(get("https://x.test", "/v1/aco/questions")).rejects.toThrow(
      "Live questions are off here.",
    );
  });
  it("doesn't show a validation error's insides", async () => {
    reply(422, { detail: [{ loc: ["body"], input: "secret" }] });
    const error: unknown = await post("https://x.test", "/v1/aco/ask", {}, {}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(String(error)).not.toContain("secret");
  });
  it("explains an unreachable API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(get("https://x.test", "/v1/aco/questions")).rejects.toThrow(/can't be reached/);
  });
  it("sends the key as a header only, and not on reads", async () => {
    const fetched = reply(200, {});
    await post("https://x.test/", "/v1/aco/ask", { question: "hi" }, { "X-Key": "secret" });
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.test/v1/aco/ask");
    expect(init.body).not.toContain("secret");
    expect((init.headers as Record<string, string>)["X-Key"]).toBe("secret");
    await get("https://x.test", "/v1/aco/questions");
    const [, read] = fetched.mock.calls[1] as unknown as [string, RequestInit | undefined];
    expect(JSON.stringify(read ?? {})).not.toContain("secret");
  });
});

describe("charts", () => {
  const value = (aco_id: string, period: string, v: number | null) => ({
    aco_id,
    aco_name: `Name ${aco_id}`,
    period,
    value: v,
  });
  const step = (name: string, result: Record<string, unknown>) => ({ name, arguments: {}, result });

  it("draws a what-if as before and after, with the after's range", () => {
    const chart = chartOf([
      step("scenario", { net: 12, low: 8, high: 14, baseline: { net_savings: 10 } }),
    ]);
    expect(chart).toMatchObject({ kind: "scenario", before: 10, after: 12, low: 8, high: 14 });
    expect(chart?.kind === "scenario" && chart.min < 8 && chart.max > 14).toBe(true);
  });
  it("names ACOs when the year is the same, and years when the ACO is", () => {
    const compare = chartOf([
      step("compare", {
        unit: "fraction",
        values: [value("A1", "2025", 0.1), value("A2", "2025", -0.1)],
      }),
    ]);
    expect(compare?.kind === "bars" && compare.bars.map((b) => [b.label, b.text])).toEqual([
      ["Name A1", "10.00%"],
      ["Name A2", "−10.00%"],
    ]);
    const trend = chartOf([
      step("trend", {
        unit: "fraction",
        values: [value("A1", "2024", 0.1), value("A1", "2025", 0.2)],
      }),
    ]);
    expect(trend?.kind === "bars" && trend.bars.map((b) => b.label)).toEqual(["PY2024", "PY2025"]);
  });
  it("breaks a quality trend where CMS changed the scoring", () => {
    const chart = chartOf([
      step("trend", {
        field: "quality_score",
        unit: "score_0_100",
        values: ["2020", "2021", "2023", "2024"].map((p) => value("A1", p, 80)),
      }),
    ]);
    expect(chart?.kind === "bars" && chart.bars.map((b) => Boolean(b.breakBefore))).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });
  it("leaves out missing values, and draws nothing with fewer than two", () => {
    const one = { unit: "fraction", values: [value("A1", "2024", null), value("A1", "2025", 0.2)] };
    expect(chartOf([step("trend", one)])).toBeNull();
    expect(chartOf([step("lookup", { value: 1 })])).toBeNull();
    expect(chartOf([step("compare", { error: { code: "x" } })])).toBeNull();
    expect(chartOf([])).toBeNull();
  });
  it("draws a ranking from its rows", () => {
    const chart = chartOf([
      step("rank", {
        unit: "dollars",
        rows: [value("A1", "2025", 5), value("A2", "2025", 4)],
      }),
    ]);
    expect(chart?.kind === "bars" && chart.bars).toHaveLength(2);
  });
});
