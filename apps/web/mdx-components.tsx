import type { MDXComponents } from "mdx/types";

const components: MDXComponents = {
  h2: (props) => <h2 className="mt-6 font-serif text-heading font-medium text-ink" {...props} />,
  p: (props) => <p className="text-prose text-body" {...props} />,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
