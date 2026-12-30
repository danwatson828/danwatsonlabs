import type { Metadata } from "next";
import { Suspense } from "react";
import { Games } from "@/components/games/games";

export const metadata: Metadata = {
  title: "Past games · Gamecall (preview)",
  description: "Every NFL game since 1999, with the chance of winning before each play.",
};

export default function Page() {
  return (
    <Suspense>
      <Games />
    </Suspense>
  );
}
