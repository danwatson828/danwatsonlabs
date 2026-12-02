import * as React from "react";
import { cn } from "../lib/utils";

export type ImageSlotProps = {
  /** Lines shown on the hatched placeholder until an image is passed. */
  caption: string[];
  /** The real image. Replaces the placeholder. */
  children?: React.ReactNode;
  className?: string;
};

export function ImageSlot({ caption, children, className }: ImageSlotProps) {
  if (children) return <div className={cn("overflow-hidden", className)}>{children}</div>;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center border-[1.5px] border-dashed border-slot-border bg-hatch p-4 text-center text-footer text-muted-foreground",
        className,
      )}
    >
      {caption.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  );
}
