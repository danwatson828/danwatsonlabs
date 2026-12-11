import Image from "next/image";
import type { MDXComponents } from "mdx/types";

type FigureProps = {
  /** Under public/, e.g. /projects/gameto11/possession.svg. Figures are drawn 400 wide. */
  src: string;
  /** What the figure shows, in a sentence. */
  alt: string;
  /** The SVG's height at 400 wide. */
  height: number;
};

/** A chart or diagram. Tap it to open it full size. On a phone it runs nearly edge to edge. */
function Figure({ src, alt, height }: FigureProps) {
  return (
    <figure className="-mx-4 my-2 sm:mx-0">
      <a href={src} target="_blank" rel="noopener" className="block max-w-[560px]">
        <Image
          src={src}
          alt={alt}
          width={400}
          height={height}
          unoptimized
          className="h-auto w-full"
        />
      </a>
    </figure>
  );
}

const components: MDXComponents = {
  h2: (props) => <h2 className="mt-6 font-serif text-heading font-medium text-ink" {...props} />,
  h3: (props) => <h3 className="mt-3 font-serif text-subheading font-medium text-ink" {...props} />,
  p: (props) => <p className="text-prose text-body" {...props} />,
  ul: (props) => <ul className="flex list-disc flex-col gap-2 pl-5" {...props} />,
  ol: (props) => <ol className="flex list-decimal flex-col gap-2 pl-5" {...props} />,
  li: (props) => <li className="text-prose text-body" {...props} />,
  strong: (props) => <strong className="font-semibold text-ink" {...props} />,
  a: (props) => (
    <a className="text-accent underline underline-offset-4 hover:no-underline" {...props} />
  ),
  pre: (props) => (
    <pre
      className="-mx-4 overflow-x-auto bg-muted px-4 py-3 text-footer text-ink sm:mx-0 sm:rounded-md"
      {...props}
    />
  ),
  Figure,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
