import { describe, expect, it } from "vitest";
import { pickVoice, sayMs, trim } from "./voice";

const v = (name: string, lang = "en-US", localService = true) =>
  ({ name, lang, localService }) as SpeechSynthesisVoice;

describe("Gus's voice", () => {
  it("picks a male voice over the default female ones", () => {
    const chrome = [
      v("Google US English", "en-US", false),
      v("Google UK English Female", "en-GB", false),
      v("Google UK English Male", "en-GB", false),
    ];
    expect(pickVoice(chrome)!.name).toBe("Google UK English Male");
    // On a Mac, Chrome also lists the Mac's voices: a quick on-device man beats the online
    // one, and the robotic novelty voices never get picked.
    const mac = [...chrome, v("Reed (English (United States))"), v("Fred"), v("Daniel", "en-GB")];
    expect(pickVoice(mac)!.name).toBe("Daniel");
    const iphone = [v("Samantha"), v("Karen", "en-AU"), v("Aaron"), v("Fred")];
    expect(pickVoice(iphone)!.name).toBe("Aaron");
    const edge = [
      v("Microsoft Aria Online (Natural) - English (United States)"),
      v("Microsoft Guy Online (Natural) - English (United States)"),
      v("Microsoft David - English (United States)"),
    ];
    expect(pickVoice(edge)!.name).toMatch(/Guy/);
  });

  it("waits about as long as a line takes to say", () => {
    expect(sayMs("Shaq with the slam!", 1)).toBeGreaterThan(1800);
    expect(sayMs("Shaq with the slam!", 1)).toBeLessThan(2400);
  });

  it("still speaks when only a female voice exists", () => {
    expect(pickVoice([v("Samantha")])!.name).toBe("Samantha");
  });
});

describe("trimming a clip", () => {
  it("finds where the sound starts and stops", () => {
    const data = new Float32Array(1000);
    data.fill(0.5, 200, 700);
    const t = trim(data, 1000);
    expect(t.from).toBeCloseTo(0.19);
    expect(t.to).toBeCloseTo(0.729);
    expect(t.peak).toBe(0.5);
  });
});
