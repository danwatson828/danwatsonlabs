import { DEFAULT } from "@dwl/gamecall-engine";
import { Tool } from "@/components/tool";
import { Limits } from "@/components/limits";

export default function Page() {
  return (
    <>
      <Tool start={DEFAULT} />
      <Limits />
    </>
  );
}
