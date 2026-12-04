import type { ReactNode } from "react";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";
import { Tip } from "./tip";

/** A word with a dotted underline that explains itself on hover or tap. */
export function Term({ k, children }: { k: GlossaryKey; children: ReactNode }) {
  return <Tip content={GLOSSARY[k]}>{children}</Tip>;
}
