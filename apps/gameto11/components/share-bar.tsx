"use client";
/**
 * Post the result. X and Facebook take the link, and their previews show the score card (/og).
 * Instagram has no web share link, so its button hands the card itself to the phone's share
 * sheet; where there's no share sheet it saves the card and copies the link. Whoever opens the
 * link watches the same game, then picks their own two players.
 */
import { useEffect, useRef, useState } from "react";

const ICON = "size-5 shrink-0";

function XLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={ICON} fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function FacebookLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={ICON} fill="currentColor">
      <path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.4V14h2.8v8z" />
    </svg>
  );
}

function InstagramLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={ICON} fill="none" stroke="currentColor">
      <rect x="3" y="3" width="18" height="18" rx="5" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="4.2" strokeWidth="2.2" />
      <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

const BTN =
  "inline-flex items-center justify-center gap-2 rounded-xl border-2 border-ink bg-panel px-3 py-2.5 text-sm font-extrabold text-ink shadow-[2px_2px_0_var(--ink)] hover:bg-slot active:translate-x-0.5 active:translate-y-0.5 active:shadow-none";

export function ShareBar({
  text,
  onMore,
  moreLabel,
}: {
  /** The post: the takeaway, then an invitation. The link goes after it. */
  text: string;
  /** The device's own share sheet, or copy the link where there isn't one. */
  onMore: () => void;
  moreLabel: string;
}) {
  const [note, setNote] = useState<string | null>(null);
  // The card is fetched ahead, so the Instagram tap can open the share sheet at once:
  // phones only allow it straight from a tap.
  const card = useRef<File | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/og${window.location.search}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (live) card.current = new File([b], "game-to-11.png", { type: "image/png" });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const url = () => window.location.href;
  const open = (href: string) => window.open(href, "_blank", "noopener,noreferrer");
  const x = () =>
    open(
      `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`,
    );
  const facebook = () =>
    open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`);
  const instagram = async () => {
    const file = card.current;
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} ${url()}` });
        return;
      }
      if (file) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      let copied = false;
      try {
        await navigator.clipboard.writeText(url());
        copied = true;
      } catch {
        /* no clipboard here */
      }
      const link = copied ? " and copied the link" : "";
      setNote(
        file
          ? `Saved the score card${link}. Post the card on Instagram${copied ? " and paste the link in your story or bio" : ""}.`
          : copied
            ? "Copied the link. Paste it in your Instagram story or bio."
            : "Couldn't make the score card here. Try Share instead.",
      );
    } catch {
      /* the share sheet was closed */
    }
  };

  return (
    <section aria-labelledby="post" className="cel p-4">
      <h2 id="post" className="font-display text-heading text-ink">
        Post the result
      </h2>
      <p className="mt-1 text-sm">
        Friends see the score, watch this game, then pick their own two players.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button type="button" onClick={x} className={BTN}>
          <XLogo /> Post on X
        </button>
        <button type="button" onClick={facebook} className={BTN}>
          <FacebookLogo /> Facebook
        </button>
        <button type="button" onClick={instagram} className={BTN}>
          <InstagramLogo /> Instagram
        </button>
        <button type="button" onClick={onMore} className={`${BTN} bg-pop hover:bg-pop`}>
          {moreLabel}
        </button>
      </div>
      {note && (
        <p role="status" className="mt-2 text-sm font-semibold text-ink">
          {note}
        </p>
      )}
    </section>
  );
}
