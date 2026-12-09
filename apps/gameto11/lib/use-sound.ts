"use client";
/**
 * Sound and voice settings for the game, remembered on this device. Both start on: it's a game.
 * Browsers hold sound back until the page has had a click, so a game opened straight from a
 * link may start "blocked" until the player taps the sound button. The game view only renders
 * in the browser (after the simulation), so reading the saved settings up front is safe.
 */
import { useCallback, useEffect, useState } from "react";
import { Arena } from "./sound";
import { canSpeak, hush } from "./voice";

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

export interface Sound {
  /** The player wants crowd and effects. */
  sound: boolean;
  /** The player wants Gus read aloud. */
  voice: boolean;
  /** Sound is wanted, but the browser is waiting for a click. */
  blocked: boolean;
  /** The arena, once it's running. */
  arena: Arena | null;
  toggleSound: () => void;
  toggleVoice: () => void;
}

const inBrowser = () => typeof window !== "undefined";

export function useSound(): Sound {
  const [sound, setSound] = useState(() => inBrowser() && stored(KEY.sound));
  const [voice, setVoice] = useState(() => inBrowser() && stored(KEY.voice) && canSpeak());
  const [arena] = useState(() =>
    inBrowser() && typeof AudioContext !== "undefined" ? new Arena() : null,
  );
  const [running, setRunning] = useState(false);

  // Try to start right away: it works if the page has already had a click.
  useEffect(() => {
    if (!arena || !sound) return;
    let live = true;
    void arena.resume().then((ok) => live && setRunning(ok));
    return () => {
      live = false;
    };
  }, [arena, sound]);

  useEffect(
    () => () => {
      arena?.stopCrowd();
      void arena?.suspend();
      hush();
    },
    [arena],
  );

  const toggleSound = useCallback(() => {
    if (!arena) return;
    if (sound && running) {
      setSound(false);
      store(KEY.sound, false);
      setRunning(false);
      void arena.suspend();
    } else {
      // Called from a click, which is what lets the browser start sound.
      setSound(true);
      store(KEY.sound, true);
      void arena.resume().then(setRunning);
    }
  }, [arena, sound, running]);

  const toggleVoice = useCallback(() => {
    setVoice((v) => {
      if (v) hush();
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
