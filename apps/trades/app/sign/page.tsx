import type { Metadata } from "next";
import { SigningCheck } from "@/components/signing-check";

export const metadata: Metadata = { title: "Can we sign him? · NBA Front Office Hub" };

export default async function SignPage({ searchParams }: PageProps<"/sign">) {
  const { team } = await searchParams;
  return (
    <div className="page-container flex flex-col gap-8 py-10 md:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="font-serif text-title text-ink">Can we sign him?</h1>
        <p className="text-lead">
          Pick a team and an offer. See which exception it fits, and what it does to the team&apos;s
          hard cap.
        </p>
        <p className="text-footer text-muted-foreground">
          Example data: the teams are made up. Rules and dollar figures are the real 2026-27 ones.
          Not modeled yet: cap holds, Bird rights for re-signing a team&apos;s own players, and max
          salaries.
        </p>
      </header>
      <SigningCheck initialTeam={typeof team === "string" ? team : undefined} />
    </div>
  );
}
