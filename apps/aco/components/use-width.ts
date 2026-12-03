"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Width of an element, so charts draw at real pixels and text never shrinks. The server can't know
 * it, so the element needs overflow-x-clip, or phones lay out the page `initial` pixels wide.
 */
export function useWidth<T extends HTMLElement>(initial = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
