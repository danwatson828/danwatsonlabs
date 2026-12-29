import { Tool } from "@/components/tool";
import { Limits } from "@/components/limits";

export default function Page() {
  return (
    <>
      <h1 className="mb-3 font-serif text-hello text-ink">Go, kick or punt?</h1>
      <Tool />
      <Limits />
    </>
  );
}
