"use client";
/**
 * Sound and voice settings for the game, remembered on this device. Both start on: it's a game.
 * Browsers hold sound back until the page has had a tap, and phones need the start to happen
 * inside that tap. So `listenForTap` (called when the app loads) starts the arena and the
 * voice on the first tap anywhere: usually "Play", before the game even appears. A game opened
 * straight from a link starts "blocked" until the player taps something.
 */
import { useCallback, useEffect, useState } from "react";
import { getArena } from "./sound";
import { canSpeak, hush, unlockVoice } from "./voice";

const KEY = { sound: "gameto11:sound", voice: "gameto11:voice" } as const;

function stored(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

function store(key: string, on: boolean) {
  try {
    window.localStorage.setItem(key, on ? "on" : "off");
  } catch {
    // Private mode: the setting lasts for this visit only.
  }
}

/** Events that count as a tap for starting sound, in every browser. */
const TAPS = ["pointerup", "touchend", "click", "keydown"] as const;
let listening = false;

function onTap() {
  if (stored(KEY.sound)) {
    const arena = getArena();
    if (arena && !arena.running) arena.unlock();
  }
  if (stored(KEY.voice)) unlockVoice();
}

/** Starts sound on the next tap, and again after the phone interrupts it. Safe to call often. */
export function listenForTap(): void {
  if (listening || typeof document === "undefined") return;
  listening = true;
  for (const e of TAPS) document.addEventListener(e, onTap, { capture: true, passive: true });
}

export interface Sound {
  /** The player wants crowd and effects. */
  sound: boolean;
  /** The player wants Gus out loud. */
  voice: boolean;
  /** Sound is wanted, but the browser is waiting for a tap. */
  blocked: boolean;
  /** The arena, once it's running. */
  arena: ReturnType<typeof getArena>;
  toggleSound: () => void;
  toggleVoice: () => void;
}

const inBrowser = () => typeof window !== "undefined";

export function useSound(): Sound {
  const [sound, setSound] = useState(() => inBrowser() && stored(KEY.sound));
  const [voice, setVoice] = useState(() => inBrowser() && stored(KEY.voice) && canSpeak());
  const [arena] = useState(getArena);
  const [running, setRunning] = useState(() => arena?.running ?? false);

  useEffect(() => {
    listenForTap();
    if (!arena) return;
    return arena.onChange(() => setRunning(arena.running));
  }, [arena]);

  // Try to start right away: it works if the page has already had a tap.
  useEffect(() => {
    if (arena && sound && !arena.running) void arena.resume();
  }, [arena, sound]);

  useEffect(
    () => () => {
      arena?.stopCrowd();
      hush();
    },
    [arena],
  );

  const toggleSound = useCallback(() => {
    if (!arena) return;
    if (sound && running) {
      setSound(false);
      store(KEY.sound, false);
      void arena.suspend();
    } else {
      // Called from a tap, which is what lets the browser start sound.
      setSound(true);
      store(KEY.sound, true);
      arena.unlock();
    }
  }, [arena, sound, running]);

  const toggleVoice = useCallback(() => {
    setVoice((v) => {
      if (v) hush();
      else unlockVoice();
      store(KEY.voice, !v);
      return !v;
    });
  }, []);

  return {
    sound,
    voice,
    blocked: sound && !running,
    arena: sound && running ? arena : null,
    toggleSound,
    toggleVoice,
  };
}
