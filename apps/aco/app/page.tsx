import { OverviewPage } from "@/components/overview-page";
import { YEARS } from "@/lib/types";

export default function Home() {
  return <OverviewPage year={YEARS[0]} />;
}
