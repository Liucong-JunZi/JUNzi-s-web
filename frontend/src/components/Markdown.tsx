import { lazy, Suspense } from 'react';

// Resolve on the server before renderToString. Only browsers that render
// Markdown need to download the parser, sanitizer and KaTeX.
const Content = import.meta.env.SSR
  ? (await import('./SafeMarkdown')).default
  : lazy(() => import('./SafeMarkdown'));

export function Markdown({ content }: { content: string }) {
  return (
    <Suspense fallback={null}>
      <Content content={content} />
    </Suspense>
  );
}
