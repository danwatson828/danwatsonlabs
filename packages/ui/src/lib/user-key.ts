/**
 * BYOK key handling for the browser.
 *
 * The user's Anthropic key lives in sessionStorage ONLY: never localStorage,
 * cookies, or any server-side store. It is sent per request in the
 * X-User-Anthropic-Key header and services/api uses it for that request only.
 */

export const USER_KEY_HEADER = "X-User-Anthropic-Key";
const STORAGE_KEY = "dwl.anthropicKey";

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.sessionStorage;
}

export function getUserKey(): string | null {
  return storage()?.getItem(STORAGE_KEY) ?? null;
}

export function setUserKey(key: string): void {
  const trimmed = key.trim();
  if (!trimmed) return clearUserKey();
  storage()?.setItem(STORAGE_KEY, trimmed);
}

export function clearUserKey(): void {
  storage()?.removeItem(STORAGE_KEY);
}

/** Headers to spread into a fetch() call; empty if no key is set. */
export function userKeyHeaders(): Record<string, string> {
  const key = getUserKey();
  return key ? { [USER_KEY_HEADER]: key } : {};
}
