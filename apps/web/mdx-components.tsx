import type { MDXComponents } from "mdx/types";

const components: MDXComponents = {
  h2: (props) => <h2 className="mt-6 font-serif text-heading font-medium text-ink" {...props} />,
  p: (props) => <p className="text-prose text-body" {...props} />,
  ul: (props) => <ul className="flex list-disc flex-col gap-2 pl-5" {...props} />,
  li: (props) => <li className="text-prose text-body" {...props} />,
  strong: (props) => <strong className="font-semibold text-ink" {...props} />,
  a: (props) => (
    <a className="text-accent underline underline-offset-4 hover:no-underline" {...props} />
  ),
};

export function useMDXComponents(): MDXComponents {
  return components;
}
