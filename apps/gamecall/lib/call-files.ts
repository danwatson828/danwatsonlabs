import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calls, type CallFile, type ListName } from "./calls";

/** A list, read on the server for the preview cards. */
export const callList = (name: ListName) =>
  calls(
    JSON.parse(
      readFileSync(join(process.cwd(), "../../data/nfl/gamecall/calls", `${name}.json`), "utf8"),
    ) as CallFile,
  );
