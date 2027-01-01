import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Games } from "@/components/games/games";
import { board } from "@/lib/coach-files";
import { gameFile } from "@/lib/game-files";
import { clearText, whenText } from "@/lib/games";
import { preview } from "@/lib/preview";
import { soFar } from "@/lib/season";

type Props = { searchParams: Promise<{ game?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { game: id } = await searchParams;
  const game = typeof id === "string" ? gameFile(id) : null;
  if (!game)
    return preview(
      "Past games",
      "Every NFL game since 1999, with the chance of winning before each play.",
    );
  return preview(
    `${game.away} ${game.score[1]}, ${game.home} ${game.score[0]} (${whenText(game)})`,
    clearText(game),
    `game=${game.id}`,
  );
}

export default async function Page({ searchParams }: Props) {
  const { game: id } = await searchParams;
  if (id !== undefined && !(typeof id === "string" && gameFile(id))) notFound();
  const all = board();
  return (
    <Suspense>
      <Games last={all.through} note={soFar(all)} />
    </Suspense>
  );
}
