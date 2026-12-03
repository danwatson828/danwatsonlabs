import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Ask } from "@/components/ask";

export const metadata: Metadata = {
  title: "Ask the data",
  description:
    "Questions about Medicare ACOs answered by an agent that can only use figures its tools return, with every source shown.",
};

export default function AskPage() {
  const api = process.env.NEXT_PUBLIC_API_URL;
  // Without an API there is nothing to ask, so there is no page.
  if (!api) notFound();
  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">Ask the data</h1>
      <p className="mt-4 max-w-3xl text-lead">
        Claude picks which tools to use. The tools read CMS&rsquo;s files and run the payment rules,
        and code checks every figure against them before you see it. Each answer shows where its
        figures came from and how it got there.
      </p>
      <Ask api={api} />
    </div>
  );
}
