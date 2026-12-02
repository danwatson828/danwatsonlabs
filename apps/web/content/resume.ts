import { resumePdf } from "./site";

/** Only facts already stated in the About copy. Dates and titles come with the real resume. */
export const resume = {
  title: "Resume",
  download: { label: "Download PDF", href: resumePdf },
  sections: [
    {
      heading: "Experience",
      items: [
        {
          title: "Innovaccer",
          detail:
            "I lead outcomes analytics, working alongside operational and strategic leaders at national health systems.",
        },
        {
          title: "Health system",
          detail: "I moved inside a health system before the vendor side.",
        },
        { title: "Attorney", detail: "I started as an attorney." },
      ],
    },
    {
      heading: "Education",
      items: [
        { title: "Master of Information and Data Science", detail: "UC Berkeley" },
        { title: "MS in Finance" },
        { title: "JD" },
      ],
    },
  ] as { heading: string; items: { title: string; detail?: string }[] }[],
};
