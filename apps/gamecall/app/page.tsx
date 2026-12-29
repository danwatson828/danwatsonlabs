import { Tool } from "@/components/tool";
import { Limits } from "@/components/limits";

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Fourth down: go for it, kick or punt?</h1>
      <Tool />
      <Limits />
    </>
  );
}
