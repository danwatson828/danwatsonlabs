import { redirect } from "next/navigation";

/** The trade finder lives in the trade lab now (the Find a deal tab). Old links still work. */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { team } = await searchParams;
  redirect(typeof team === "string" ? `/trade?team=${encodeURIComponent(team)}` : "/trade");
}
