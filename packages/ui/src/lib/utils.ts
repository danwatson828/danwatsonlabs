import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Custom --text-* sizes from globals.css. Unlisted, tailwind-merge reads them as text colors. */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display",
            "title",
            "hello",
            "heading",
            "subheading",
            "wordmark",
            "card-title",
            "stat",
            "lead",
            "prose",
            "blurb",
            "link",
            "footer",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
