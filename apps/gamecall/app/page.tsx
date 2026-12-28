import { Tool } from "@/components/tool";
import { Limits } from "@/components/limits";

export default function Page() {
  return (
    <>
      <h1 className="font-serif text-hello text-ink">Fourth down: go, kick or punt?</h1>
      <p className="mt-1 mb-4">
        Set the situation. See what each choice does to the chance to win.
      </p>
      <Tool />
      <Limits />
    </>
  );
}
