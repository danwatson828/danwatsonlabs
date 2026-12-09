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

/**
 * Says one line, replacing anything still being said. Resolves when it's done, or after a
 * time limit, so the game can never wait forever on a voice that stalls.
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
    const limit = setTimeout(resolve, 4000);
    const done = () => {
      clearTimeout(limit);
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });
}

export function hush(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}
