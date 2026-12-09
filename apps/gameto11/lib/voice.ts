/**
 * Gus Glass's calls, shouted by the device's own speech voice (a male one when there is one):
 * short and fast, and higher and quicker on the big plays. Gus is a fictional commentator; the
 * voice is whatever the device provides, never a recording of a real announcer (PRD, likeness
 * rules). Nothing is sent anywhere: speechSynthesis runs on the device.
 */
import { spoken } from "./sound-cues";

/**
 * Gus is a man, and loud. Male voices in the order we'd rather hear them: natural (neural)
 * voices first, then Apple's enhanced ones, then whatever male voice the device has. Names
 * differ by browser and device; anything matching FEMALE is used only if nothing else exists.
 */
const MALE = [
  /Andrew.*Natural/,
  /Brian.*Natural/,
  /Guy.*Natural/,
  /Christopher.*Natural/,
  /Eric.*Natural/,
  /Roger.*Natural/,
  /Davis/,
  /Evan/,
  /Nathan/,
  /\bTom\b/,
  /\bAlex\b/,
  /\bAaron\b/,
  /Google UK English Male/,
  /Microsoft (David|Mark|Ryan|George)/,
  /\bDaniel\b/,
  /\bArthur\b/,
  /\bGordon\b/,
  /\bReed\b/,
  /\bmale\b/i,
];
const FEMALE =
  /female|Samantha|Karen|Moira|Tessa|Victoria|Zira|Aria|Jenny|Susan|Hazel|Serena|Allison|Ava|Nicky|Kathy|Martha|Catherine|Fiona|Veena|Google US English$/i;

export const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

/** Lower is better: the first male pattern a voice matches, then US English, then quality. */
function rank(v: SpeechSynthesisVoice): number {
  if (FEMALE.test(v.name)) return 1000;
  const m = MALE.findIndex((re) => re.test(v.name));
  return (
    (m < 0 ? 100 : m * 3) +
    (v.lang === "en-US" ? 0 : 1) +
    (/Enhanced|Premium|Natural|Neural/.test(v.name) ? -2 : 0)
  );
}

let voices: SpeechSynthesisVoice[] = [];
function loadVoices() {
  voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
}
// Some browsers fill the list later: keep it fresh, so the first call isn't the default voice.
if (canSpeak()) {
  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
}

export function pickVoice(list: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return [...list].sort((x, y) => rank(x) - rank(y))[0];
}

/** Calls that get the big voice: higher and faster, like the crowd just stood up. */
const HYPE =
  /Boomshakalaka|slam|throws it down|downtown|lets it fly|on fire|heating up|Game point|Rejected|says no|Get that|Game over|That's the game|takes the lead|tied/i;

let unlocked = false;

/**
 * iOS speaks only if the first line starts inside a tap. Say nothing, quietly, from the first
 * one (lib/use-sound.ts), and every line after that is allowed.
 */
export function unlockVoice(): void {
  if (unlocked || !canSpeak()) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  window.speechSynthesis.speak(u);
}

/**
 * Says one line, replacing anything still being said. Resolves when it's done, when it hasn't
 * started within a second (the browser is holding speech back), or after a time limit, so the
 * game never waits on a voice that stalls.
 */
export function say(text: string, fast: boolean): Promise<void> {
  if (!canSpeak()) return Promise.resolve();
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(spoken(text));
  if (!voices.length) loadVoices();
  const voice = pickVoice(voices);
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  }
  const hype = HYPE.test(text);
  u.rate = (hype ? 1.2 : 1.1) * (fast ? 1.25 : 1);
  u.pitch = hype ? 1.3 : 1.05;
  u.volume = 1;
  return new Promise((resolve) => {
    const limit = setTimeout(resolve, 3000);
    const stalled = setTimeout(done, 1000);
    function done() {
      clearTimeout(limit);
      clearTimeout(stalled);
      resolve();
    }
    u.onstart = () => clearTimeout(stalled);
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });
}

export function hush(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}
