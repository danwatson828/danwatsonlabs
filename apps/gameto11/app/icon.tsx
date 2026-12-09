/** The tab icon: the logo's basketball. */
import { ImageResponse } from "next/og";
import { BallMark } from "@/components/ball-mark";
import { OG } from "@/lib/og-palette";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<BallMark size={32} ball={OG.ball} ink={OG.ink} />, size);
}
