import { InkTabs } from "../page";

const TABS = [
  ["/coaches", "Coaches"],
  ["/teams", "Teams"],
  ["/league", "League"],
] as const;

/** The three ways to look at the grades. */
export const Tabs = ({ on }: { on: (typeof TABS)[number][0] }) => (
  <InkTabs label="Grades" on={on} tabs={TABS} />
);
