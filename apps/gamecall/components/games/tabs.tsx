import { InkTabs } from "../page";

const TABS = [
  ["/games", "Every game"],
  ["/games/calls", "Best and worst calls"],
] as const;

/** The two ways into past games. */
export const GameTabs = ({ on }: { on: (typeof TABS)[number][0] }) => (
  <InkTabs label="Past games" on={on} tabs={TABS} />
);
