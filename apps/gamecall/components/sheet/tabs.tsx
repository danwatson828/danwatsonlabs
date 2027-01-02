import { InkTabs } from "@/components/page";

const TABS = [
  ["/sheet", "Fourth down"],
  ["/sheet/goal-line", "Score or wait"],
  ["/sheet/clock", "Clock"],
] as const;

export const SheetTabs = ({ on }: { on: (typeof TABS)[number][0] }) => (
  <InkTabs label="Call sheets" on={on} tabs={TABS} />
);
