/**
 * Gus Glass's calls, out loud. First choice: his recorded clips (public/voice, made by
 * scripts/render-voice.mjs from a stock computer voice), stitched together and played through
 * Web Audio, where he can be as loud as the game needs: the browser's speech voice can't go
 * above the device's own level, and a crowd at that level buried him. If a clip is missing or
 * won't load, the device's speech voice says the line instead (a male one when there is one).
 * Gus is a fictional commentator, never a recording of a real announcer (PRD, likeness rules).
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

const hasSpeech = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;
const AudioCtx = (): typeof AudioContext | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);

export const canSpeak = (): boolean => hasSpeech() || AudioCtx() !== undefined;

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
if (hasSpeech()) {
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
 * iOS plays sound only if it first starts inside a tap. From the first one (lib/use-sound.ts):
 * start Gus's audio, and say nothing, quietly, so the speech voice is allowed too.
 */
export function unlockVoice(): void {
  const c = voiceCtx();
  if (c && c.state !== "running") {
    const blip = c.createBufferSource();
    blip.buffer = c.createBuffer(1, 1, 22050);
    blip.connect(c.destination);
    blip.start();
    void c.resume().catch(() => {});
  }
  if (unlocked || !hasSpeech()) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  window.speechSynthesis.speak(u);
}

// --- The recorded voice ---------------------------------------------------------------------

/**
 * How loud Gus is. Each clip is brought up to the same peak, then a compressor evens the words
 * out and the makeup gain puts him well above the arena (lib/sound.ts): he's the loudest thing
 * in the game.
 */
const PEAK = 0.9;
const MAKEUP = 2.4;
/** The breath between a name and the words around it. */
const GAP = 0.04;

interface Clip {
  buf: AudioBuffer;
  /** The clip with its silence trimmed, in seconds. */
  from: number;
  to: number;
  gain: number;
}

let ctx: AudioContext | null = null;
let bus: AudioNode | null = null;
let playing: AudioBufferSourceNode[] = [];
const clips = new Map<string, Promise<Clip | null>>();

function voiceCtx(): AudioContext | null {
  if (ctx) return ctx;
  const Ctx = AudioCtx();
  if (!Ctx) return null;
  try {
    ctx = new Ctx();
  } catch {
    return null;
  }
  const even = ctx.createDynamicsCompressor();
  even.threshold.value = -28;
  even.knee.value = 6;
  even.ratio.value = 6;
  even.attack.value = 0.002;
  even.release.value = 0.12;
  const makeup = ctx.createGain();
  makeup.gain.value = MAKEUP;
  // A last catch so a loud word never clips, with a little room for what gets past it.
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -4;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.05;
  const room = ctx.createGain();
  room.gain.value = 0.89;
  even.connect(makeup).connect(limit).connect(room).connect(ctx.destination);
  bus = even;
  return ctx;
}

/** Where the sound starts and stops in a clip: `say` leaves a little silence at each end. */
export function trim(data: Float32Array, rate: number): { from: number; to: number; peak: number } {
  let peak = 0;
  let first = -1;
  let last = -1;
  for (let i = 0; i < data.length; i++) {
    const x = Math.abs(data[i]!);
    if (x > peak) peak = x;
    if (x > 0.02) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0) return { from: 0, to: data.length / rate, peak };
  return {
    from: Math.max(0, first / rate - 0.01),
    to: Math.min(data.length / rate, last / rate + 0.03),
    peak,
  };
}

async function load(url: string): Promise<Clip | null> {
  const c = voiceCtx();
  if (!c) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await c.decodeAudioData(await res.arrayBuffer());
    const { from, to, peak } = trim(buf.getChannelData(0), buf.sampleRate);
    return { buf, from, to, gain: peak > 0 ? PEAK / peak : 1 };
  } catch {
    return null;
  }
}

/** Fetches clips ahead of time: a game loads every clip its calls need when it starts. */
export function preloadClips(urls: readonly string[]): void {
  for (const url of urls) if (!clips.has(url)) clips.set(url, load(url));
}

const within = <T>(p: Promise<T>, ms: number, late: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(late), ms))]);

function stopClips() {
  for (const s of playing) {
    try {
      s.stop();
    } catch {
      // Already done.
    }
  }
  playing = [];
}

/**
 * Plays a call from its clips, back to back. Resolves true when it has finished, or false at
 * once if any clip is missing or the audio won't start, so the speech voice can take the line.
 */
async function playClips(
  urls: readonly string[],
  rate: number,
  on: { onStart?: () => void; onEnd?: () => void },
): Promise<boolean> {
  const c = voiceCtx();
  if (!c || !bus || !urls.length) return false;
  preloadClips(urls);
  const got = await within(Promise.all(urls.map((u) => clips.get(u)!)), 900, null);
  if (!got || got.some((x) => !x)) return false;
  if (c.state !== "running")
    await within(
      c.resume().then(() => true),
      300,
      false,
    );
  if (c.state !== "running") return false;
  stopClips();
  hushSpeech();
  const start = c.currentTime + 0.03;
  let t = start;
  for (const clip of got as Clip[]) {
    const src = c.createBufferSource();
    src.buffer = clip.buf;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = clip.gain;
    src.connect(g).connect(bus);
    src.start(t, clip.from, clip.to - clip.from);
    playing.push(src);
    t += (clip.to - clip.from) / rate + GAP;
  }
  const mine = playing;
  on.onStart?.();
  await new Promise((r) => setTimeout(r, (t - c.currentTime) * 1000));
  if (playing === mine) playing = [];
  on.onEnd?.();
  return true;
}

/** About how long a line takes to say, so the game can wait for it but never forever. */
export function sayMs(text: string, rate: number): number {
  const words = text.trim().split(/\s+/).length;
  return 600 + (words * 360) / rate;
}

/**
 * Says one line, replacing anything still being said: from its recorded clips when it has
 * them, otherwise with the speech voice. `onStart` and `onEnd` bracket the actual sound (the
 * arena ducks under it). Resolves when the line is done.
 */
export async function say(
  line: { text: string; clips?: readonly string[] | null },
  fast: boolean,
  on: { onStart?: () => void; onEnd?: () => void } = {},
): Promise<void> {
  const hype = HYPE.test(line.text);
  const rate = (hype ? 1.06 : 1) * (fast ? 1.2 : 1);
  if (line.clips && (await playClips(line.clips, rate, on))) return;
  return speak(line.text, fast, on);
}

/**
 * The fallback: the device's speech voice. Resolves when the line is done, or if it hasn't
 * started in 1.5 seconds, or well past how long it should take, so the game never hangs on a
 * voice that stalls. Resolving never cuts Gus off: a late line still plays out.
 */
function speak(
  text: string,
  fast: boolean,
  on: { onStart?: () => void; onEnd?: () => void },
): Promise<void> {
  if (!hasSpeech()) return Promise.resolve();
  stopClips();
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

function hushSpeech() {
  if (hasSpeech() && (window.speechSynthesis.speaking || window.speechSynthesis.pending))
    window.speechSynthesis.cancel();
}

export function hush(): void {
  stopClips();
  if (hasSpeech()) window.speechSynthesis.cancel();
}
