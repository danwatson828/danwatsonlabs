import type { Metadata } from "next";
import { DirectoryPage } from "@/components/directory-page";
import { YEARS } from "@/lib/types";

export const metadata: Metadata = {
  title: "All ACOs",
  description: "Every Medicare Shared Savings Program ACO, with filters, sorting and a download.",
};

export default function Acos() {
  return <DirectoryPage year={YEARS[0]} />;
}
