import { InkTabs } from "../page";

const TABS = [
  ["/model", "Accuracy"],
  ["/dataset", "Open dataset"],
] as const;

export const ModelTabs = ({ on }: { on: (typeof TABS)[number][0] }) => (
  <InkTabs label="Model" on={on} tabs={TABS} />
);
