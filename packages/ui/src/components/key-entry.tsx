"use client";

import * as React from "react";
import { clearUserKey, getUserKey, setUserKey } from "../lib/user-key";
import { Button } from "./button";
import { Input } from "./input";

/**
 * Lets a visitor paste their own Anthropic key (BYOK mode).
 * The key is kept in sessionStorage only and cleared when the tab closes.
 */
export function KeyEntry({ onChange }: { onChange?: (hasKey: boolean) => void }) {
  const [draft, setDraft] = React.useState("");
  const [hasKey, setHasKey] = React.useState(false);

  React.useEffect(() => {
    setHasKey(getUserKey() !== null);
  }, []);

  function update(next: boolean) {
    setHasKey(next);
    onChange?.(next);
  }

  if (hasKey) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">Using your Anthropic key for this tab.</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            clearUserKey();
            update(false);
          }}
        >
          Forget key
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setUserKey(draft);
        setDraft("");
        update(getUserKey() !== null);
      }}
    >
      <label htmlFor="dwl-anthropic-key" className="text-sm font-medium">
        Your Anthropic API key
      </label>
      <div className="flex gap-2">
        <Input
          id="dwl-anthropic-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={!draft.trim()}>
          Use key
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Stored in this browser tab only (sessionStorage). Sent with each request and never logged or
        saved on the server.
      </p>
    </form>
  );
}
