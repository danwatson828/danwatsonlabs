import { InkTabs } from "../page";

const TABS = [
  ["/games", "Every game"],
  ["/games/calls", "Biggest gains and costs"],
] as const;

/** The two ways into past games. */
export const GameTabs = ({ on }: { on: (typeof TABS)[number][0] }) => (
  <InkTabs label="Past games" on={on} tabs={TABS} />
);
