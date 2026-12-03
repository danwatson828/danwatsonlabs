import { ListPage } from "@/components/list-page";
import { YEARS } from "@/lib/types";

export default function Home() {
  return <ListPage year={YEARS[0]} />;
}
