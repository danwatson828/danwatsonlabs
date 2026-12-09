/**
 * Gus Glass's calls, shouted by the browser's own speech voice: short and fast, like an arcade. Gus is a fictional commentator; the
 * voice is whatever the device provides, never a recording of a real announcer (PRD, likeness
 * rules). Nothing is sent anywhere: speechSynthesis runs on the device.
 */
import { spoken } from "./sound-cues";

const PREFERRED = /Google US English|Daniel|Alex|Aaron|Fred|Samantha/;

export const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  return voices.find((v) => PREFERRED.test(v.name)) ?? voices[0];
}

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
  const voice = pickVoice();
  if (voice) u.voice = voice;
  u.rate = fast ? 1.5 : 1.25;
  u.pitch = 1.1;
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
