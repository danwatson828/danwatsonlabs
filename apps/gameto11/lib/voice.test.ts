import { describe, expect, it } from "vitest";
import { pickVoice } from "./voice";

const v = (name: string, lang = "en-US") => ({ name, lang }) as SpeechSynthesisVoice;

describe("Gus's voice", () => {
  it("picks a male voice over the default female ones", () => {
    const chrome = [
      v("Google US English"),
      v("Google UK English Female", "en-GB"),
      v("Google UK English Male", "en-GB"),
    ];
    expect(pickVoice(chrome)!.name).toBe("Google UK English Male");
    const iphone = [v("Samantha"), v("Karen", "en-AU"), v("Aaron"), v("Fred")];
    expect(pickVoice(iphone)!.name).toBe("Aaron");
    const edge = [
      v("Microsoft Aria Online (Natural) - English (United States)"),
      v("Microsoft Guy Online (Natural) - English (United States)"),
      v("Microsoft David - English (United States)"),
    ];
    expect(pickVoice(edge)!.name).toMatch(/Guy/);
  });

  it("still speaks when only a female voice exists", () => {
    expect(pickVoice([v("Samantha")])!.name).toBe("Samantha");
  });
});
