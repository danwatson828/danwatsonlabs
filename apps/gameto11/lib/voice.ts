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
 * differ by browser and device; anything matching FEMALE is used only if nothing else exists,
 * and the Mac's novelty voices (Zarvox, Bubbles, the robotic Reed and Rocko) never.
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
  /\bAaron\b/,
  /\bDaniel\b/,
  /\bArthur\b/,
  /\bGordon\b/,
  /\bAlex\b/,
  /Google UK English Male/,
  /Microsoft (David|Mark|Ryan|George)/,
  /\bRishi\b/,
  /\bmale\b/i,
];
const FEMALE =
  /female|Samantha|Karen|Moira|Tessa|Victoria|Zira|Aria|Jenny|Susan|Hazel|Serena|Allison|Ava|Nicky|Kathy|Martha|Catherine|Fiona|Veena|Google US English$/i;
const NOVELTY =
  /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Eddy|Flo\b|Fred|Good News|Grandma|Grandpa|Jester|Junior|Organ|Ralph|Reed|Rocko|Sandy|Shelley|Superstar|Trinoids|Whisper|Wobble|Zarvox/;

export const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

/**
 * Lower is better: the first male pattern a voice matches, then US English, then quality. A
 * voice that runs online (Chrome's Google voices) can take a second to start, so a good
 * on-device voice beats it; Edge's online natural voices are quick and the best there is.
 */
function rank(v: SpeechSynthesisVoice): number {
  if (NOVELTY.test(v.name)) return 2000;
  if (FEMALE.test(v.name)) return 1000;
  const m = MALE.findIndex((re) => re.test(v.name));
  const natural = /Enhanced|Premium|Natural|Neural/.test(v.name);
  return (
    (m < 0 ? 100 : m * 3) +
    (v.lang === "en-US" ? 0 : 1) +
    (natural ? -2 : 0) +
    (v.localService === false && !natural ? 30 : 0)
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

/** Calls that get the big voice: a bit higher and faster, like the crowd just stood up. */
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

/** About how long a line takes to say, so the game can wait for it but never forever. */
export function sayMs(text: string, rate: number): number {
  const words = text.trim().split(/\s+/).length;
  return 600 + (words * 360) / rate;
}

/**
 * Says one line, replacing anything still being said. `onStart` and `onEnd` bracket the actual
 * speech (the arena ducks under it). Resolves when the line is done, or if it hasn't started in
 * 1.5 seconds, or well past how long it should take, so the game never hangs on a voice that
 * stalls. Resolving never cuts Gus off: a late line still plays out, over the next play.
 */
export function say(
  text: string,
  fast: boolean,
  on: { onStart?: () => void; onEnd?: () => void } = {},
): Promise<void> {
  if (!canSpeak()) return Promise.resolve();
  const synth = window.speechSynthesis;
  const busy = synth.speaking || synth.pending;
  if (busy) synth.cancel();
  const u = new SpeechSynthesisUtterance(spoken(text));
  if (!voices.length) loadVoices();
  const voice = pickVoice(voices);
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  }
  const hype = HYPE.test(text);
  u.rate = (hype ? 1.15 : 1.08) * (fast ? 1.2 : 1);
  u.pitch = hype ? 1.12 : 1;
  u.volume = 1;
  return new Promise((resolve) => {
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      on.onEnd?.();
      resolve();
    };
    const limit = setTimeout(end, sayMs(text, u.rate) + 1500);
    const stalled = setTimeout(resolve, 1500);
    u.onstart = () => {
      clearTimeout(stalled);
      on.onStart?.();
    };
    u.onend = () => {
      clearTimeout(limit);
      clearTimeout(stalled);
      end();
    };
    u.onerror = u.onend;
    // Chrome drops a line spoken in the same moment as a cancel: give it a beat.
    if (busy) setTimeout(() => synth.speak(u), 80);
    else synth.speak(u);
  });
}

export function hush(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}
