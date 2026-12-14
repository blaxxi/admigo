import { cn } from "cn";
import { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import { markdownText } from "./plain-text";

export type MarkdownImages =
  "block" | "link" | "same-origin" | "inline" | { readonly allow: readonly string[] };

export interface MarkdownProps {
  readonly children: string;
  readonly html?: boolean;
  readonly citations?: boolean;
  readonly images?: MarkdownImages;
  readonly className?: string;
}

export const PARAGRAPH = "text-sm text-pretty text-text";

function loadBody() {
  return import("./markdown-body");
}

const MarkdownBody = lazy(async () => ({ default: (await loadBody()).MarkdownBody }));

export function preloadMarkdown(): void {
  void loadBody();
}

export function Markdown({
  children,
  html = false,
  citations = false,
  images = "same-origin",
  className,
}: MarkdownProps): ReactElement {
  return (
    <div
      data-slot="markdown"
      className={cn("flex min-w-0 flex-col gap-3 text-sm text-text wrap-break-word", className)}
    >
      <Suspense fallback={<p className={PARAGRAPH}>{markdownText(children)}</p>}>
        <MarkdownBody html={html} citations={citations} images={images}>
          {children}
        </MarkdownBody>
      </Suspense>
    </div>
  );
}
