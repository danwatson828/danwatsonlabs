/**
 * The arena, synthesized with the Web Audio API: a crowd that hums under the game and a few
 * sounds for the plays. Nothing is recorded or downloaded, so there is nothing to license and
 * nothing to load. Browsers only allow sound after the user has interacted with the page, so
 * the arena starts suspended until `unlock` runs inside a tap (lib/use-sound.ts listens for the
 * first one). Phones are stricter than desktops: iOS needs the start to happen inside the tap
 * itself, and mutes Web Audio when the ringer is on silent unless the page asks for playback.
 */
import type { Cue } from "./sound-cues";

/**
 * The arena sits well under Gus. Browser speech can't be turned up, so the only way to make him
 * loud is to keep everything else down: a soft crowd bed, short warm reactions, and a gentle
 * compressor that only catches the peaks.
 */
const MASTER = 0.55;
const MAKEUP = 1.3;
/** The arena's level under Gus's voice: almost gone. */
const DUCK = 0.06;

/** A fixed noise source. The UI has no randomness (model spec, section 9), even in its hiss. */
function noiseSource(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let shared: Arena | null = null;

/** The one arena for the page, made on first use (browser only). It outlives a single game. */
export function getArena(): Arena | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  shared ??= new Arena();
  return shared;
}

export class Arena {
  private ctx: AudioContext;
  private master: GainNode;
  /** Turns the whole arena down while Gus talks: browser speech can't be made louder. */
  private ducker: GainNode;
  private crowd: GainNode;
  private noise: AudioBuffer;
  private bed: AudioBufferSourceNode | null = null;
  private offset = noiseSource(11);

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = MASTER;
    const squash = this.ctx.createDynamicsCompressor();
    squash.threshold.value = -18;
    squash.knee.value = 10;
    squash.ratio.value = 4;
    squash.attack.value = 0.003;
    squash.release.value = 0.25;
    const makeup = this.ctx.createGain();
    makeup.gain.value = MAKEUP;
    this.ducker = this.ctx.createGain();
    this.master.connect(this.ducker).connect(squash).connect(makeup).connect(this.ctx.destination);
    this.crowd = this.ctx.createGain();
    this.crowd.gain.value = 0;
    this.crowd.connect(this.master);
    this.noise = this.makeNoise(2);
  }

  get running(): boolean {
    return this.ctx.state === "running";
  }

  /** Calls `fn` whenever the context starts, stops or is interrupted (a call, the lock screen). */
  onChange(fn: () => void): () => void {
    this.ctx.addEventListener("statechange", fn);
    return () => this.ctx.removeEventListener("statechange", fn);
  }

  /**
   * Starts sound. Must run synchronously inside a tap or a key press: iOS ignores a start from
   * anywhere else. Asks for "playback" so the silent switch doesn't mute the game (Safari 17+),
   * and plays one silent sample, which is what older iOS needs to really start.
   */
  unlock(): void {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    try {
      if (nav.audioSession) nav.audioSession.type = "playback";
    } catch {
      // Not supported: the silent switch may mute the game.
    }
    void this.ctx.resume().catch(() => undefined);
    const src = this.ctx.createBufferSource();
    src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    src.connect(this.ctx.destination);
    src.start(0);
  }

  async resume(): Promise<boolean> {
    if (this.ctx.state !== "running") await this.ctx.resume().catch(() => undefined);
    return this.running;
  }

  async suspend(): Promise<void> {
    if (this.ctx.state === "running") await this.ctx.suspend().catch(() => undefined);
  }

  /** The crowd's hum under the game: warm filtered noise with a slow swell, no hiss. */
  startCrowd(level: number): void {
    if (!this.bed) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      // Phone speakers drop the low rumble, and anything bright sounds like static: the murmur
      // sits between, where voices in a crowd would.
      const murmur = this.soft(200, 800);
      const swell = this.ctx.createGain();
      swell.gain.value = 0.8;
      const lfo = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      lfo.frequency.value = 0.13;
      depth.gain.value = 0.2;
      lfo.connect(depth).connect(swell.gain);
      src.connect(murmur[0]);
      murmur[1].connect(swell);
      swell.connect(this.crowd);
      src.start();
      lfo.start();
      this.bed = src;
    }
    this.setCrowd(level);
  }

  setCrowd(level: number): void {
    const t = this.ctx.currentTime;
    this.crowd.gain.cancelScheduledValues(t);
    this.crowd.gain.setTargetAtTime(0.05 + 0.08 * level, t, 0.6);
  }

  stopCrowd(): void {
    const t = this.ctx.currentTime;
    this.crowd.gain.setTargetAtTime(0, t, 0.3);
    const bed = this.bed;
    this.bed = null;
    if (bed) setTimeout(() => bed.stop(), 1500);
  }

  close(): void {
    this.bed?.stop();
    void this.ctx.close().catch(() => undefined);
  }

  /** Down fast when Gus starts, back up slowly when he's done, like a broadcast mix. */
  duck(on: boolean): void {
    const g = this.ducker.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(on ? DUCK : 1, now, on ? 0.04 : 0.3);
  }

  play(cues: readonly Cue[]): void {
    if (!this.running) return;
    let dribbles = 0;
    for (const c of cues) {
      if (c === "dribble") this.dribble(0.12 + 0.28 * dribbles++);
      else this[c](0);
    }
  }

  // --- The sounds. Each starts `delay` seconds from now. ------------------------------------

  private dribble(delay: number) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.env(t, 0.005, 0.09, 0.5);
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.08);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.12);
    // The slap on the floor, in the range a phone speaker can play.
    this.burst(t, 0.035, 0.25, this.band(1000, 1.2));
  }

  private bounce(delay: number) {
    this.dribble(delay);
  }

  private swish(delay: number) {
    const t = this.ctx.currentTime + delay + 0.05;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 3500;
    this.burst(t, 0.28, 0.12, hp, 0.04);
  }

  private rim(delay: number) {
    const t = this.ctx.currentTime + delay + 0.05;
    for (const [f, v] of [
      [520, 0.25],
      [1245, 0.18],
      [1980, 0.12],
    ] as const) {
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.connect(this.env(t, 0.002, 0.45, v));
      o.start(t);
      o.stop(t + 0.5);
    }
    this.burst(t, 0.02, 0.3, this.band(2500, 1));
  }

  private block(delay: number) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    o.connect(this.env(t, 0.003, 0.18, 0.6));
    o.start(t);
    o.stop(t + 0.2);
    this.burst(t, 0.07, 0.4, this.band(650, 1));
  }

  private whistle(delay: number) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const trill = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    o.frequency.value = 2900;
    trill.frequency.value = 28;
    depth.gain.value = 90;
    trill.connect(depth).connect(o.frequency);
    o.connect(this.env(t, 0.01, 0.45, 0.12, 0.3));
    o.start(t);
    trill.start(t);
    o.stop(t + 0.5);
    trill.stop(t + 0.5);
  }

  private cheer(delay: number) {
    this.crowdBurst(delay, 0.22, 1.1, 1100);
  }

  private roar(delay: number) {
    this.crowdBurst(delay, 0.34, 2, 1200);
  }

  private ooh(delay: number) {
    this.crowdBurst(delay, 0.2, 0.9, 800);
  }

  private groan(delay: number) {
    this.crowdBurst(delay, 0.14, 0.8, 600);
  }

  private buzzer(delay: number) {
    const t = this.ctx.currentTime + delay;
    const lp = this.lowpass(1600);
    lp.connect(this.env(t, 0.01, 0.9, 0.08, 0.75));
    for (const f of [196, 198.5]) {
      const o = this.ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      o.stop(t + 1);
    }
  }

  // --- Building blocks. ----------------------------------------------------------------------

  /** Noise through a filter, as a crowd: rises, holds a moment, falls away. */
  private crowdBurst(delay: number, level: number, length: number, center: number) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.15);
    g.gain.setTargetAtTime(0, t + 0.15 + length * 0.3, length / 3);
    const [into, out] = this.soft(220, center);
    src.connect(into);
    out.connect(g).connect(this.master);
    src.start(t, this.offset() * 1.5);
    src.stop(t + length + 1);
  }

  /** A short burst of noise through `filter`, with a quick attack. */
  private burst(t: number, length: number, level: number, filter: AudioNode, attack = 0.002) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.connect(filter).connect(this.env(t, attack, length, level));
    src.start(t, this.offset() * 1.5);
    src.stop(t + length + 0.1);
  }

  /** A gain envelope into the master: attack, then decay to silence over `length`. */
  private env(t: number, attack: number, length: number, level: number, hold = 0): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.setValueAtTime(level, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + length);
    g.connect(this.master);
    return g;
  }

  private band(freq: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** A gentle band: everything between `low` and `high` Hz, with soft edges. */
  private soft(low: number, high: number): [BiquadFilterNode, BiquadFilterNode] {
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = low;
    hp.Q.value = 0.5;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = high;
    lp.Q.value = 0.5;
    hp.connect(lp);
    return [hp, lp];
  }

  private lowpass(freq: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    return f;
  }

  /** Brown-ish noise: white noise, smoothed, so the crowd sounds warm instead of hissing. */
  private makeNoise(seconds: number): AudioBuffer {
    const n = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    const r = noiseSource(7);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const white = r() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      d[i] = last * 3.5 + white * 0.03;
    }
    return buf;
  }
}
