import type { Metadata } from "next";
import { Limits } from "@/components/limits";
import { Tool } from "@/components/tool";
import { answerOf, describe } from "@/lib/answer";
import { toLink } from "@/lib/link";
import { opened, type Search } from "@/lib/opened";
import { preview } from "@/lib/preview";

type Props = { searchParams: Search };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { situation, broken } = await opened(searchParams);
  if (broken) return {};
  try {
    const answer = await answerOf(situation);
    if (!answer) return {};
    // The image gets a link made now, so an app that keeps pictures drops the old model's.
    const card = toLink(situation).split("?")[1]!;
    return {
      ...preview(answer.summary.headline, describe(situation, answer), card),
      alternates: { canonical: "/" },
    };
  } catch (e) {
    console.error("no preview for a shared call", e);
    return {}; // the page itself works without the server's answer
  }
}

/** The main tool, opened on a shared situation or a past play. */
export default async function Page({ searchParams }: Props) {
  const { situation, note } = await opened(searchParams);
  return (
    <>
      <Tool key={toLink(situation)} start={situation} note={note} />
      <Limits />
    </>
  );
}
