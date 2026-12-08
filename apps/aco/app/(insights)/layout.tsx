import { Tabs } from "@/components/tabs";

const TABS = [
  { label: "Overview", href: "/insights" },
  { label: "What goes with saving more", href: "/drivers" },
  { label: "Risk scores and care use", href: "/case-mix" },
  { label: "Where savings come from", href: "/savings" },
];

/** The studies behind the app, each its own screen, with tabs to move between them. */
export default function InsightsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="page-container mb-8">
        <Tabs label="Insights" tabs={TABS} />
      </div>
      {children}
    </>
  );
}
