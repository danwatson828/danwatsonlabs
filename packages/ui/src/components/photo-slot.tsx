import { cn } from "../lib/utils";
import { ImageSlot, type ImageSlotProps } from "./image-slot";

export function PhotoSlot({ className, ...props }: ImageSlotProps) {
  return <ImageSlot className={cn("aspect-[4/5] w-full rounded-photo", className)} {...props} />;
}
