import { Image01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { findAndReplace } from "mdast-util-find-and-replace";
import { useMemo } from "react";
import type { ComponentProps, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { defaultRemarkPlugins, defaultRehypePlugins, Streamdown } from "streamdown";
import { cn } from "cn";
import { safeHref, webUrl } from "@/shared/lib";
import { PARAGRAPH } from "./markdown";
import type { MarkdownImages, MarkdownProps } from "./markdown";

const SAFE_PLUGINS = [defaultRehypePlugins["sanitize"]].filter((plugin) => plugin !== undefined);
const HTML_PLUGINS = [
  defaultRehypePlugins["raw"],
  defaultRehypePlugins["sanitize"],
  defaultRehypePlugins["undoubleClobberPrefix"],
].filter((plugin) => plugin !== undefined);

const LINK =
  "font-medium text-text-strong underline decoration-border-strong underline-offset-3 transition-colors duration-instant hover:decoration-text-strong focus-visible:focus-ring rounded-xs";

type Components = NonNullable<ComponentProps<typeof Streamdown>["components"]>;

const CITATION = /\[(\d+)\]/g;

function citationMarkers() {
  return (tree: Parameters<typeof findAndReplace>[0]) => {
    findAndReplace(tree, [
      CITATION,
      (_match: string, marker: string) => ({
        type: "emphasis",
        children: [{ type: "text", value: marker }],
        data: { hName: "sup" },
      }),
    ]);
  };
}

const REMARK_PLUGINS = Object.values(defaultRemarkPlugins);
const CITED_PLUGINS = [...REMARK_PLUGINS, citationMarkers];

const REL = "noopener noreferrer nofollow";
const INLINE_IMAGE = /^data:image\/(png|gif|jpe?g|webp|avif);/i;

type ImageShow = "inline" | "link" | "none";

function imageShow(src: string, images: MarkdownImages): ImageShow {
  if (images === "block") return "none";
  if (INLINE_IMAGE.test(src)) return images === "link" ? "none" : "inline";
  const url = webUrl(src, globalThis.location.href);
  if (url === undefined) return "none";
  if (images === "inline") return "inline";
  if (images === "link") return "link";
  if (url.origin === globalThis.location.origin) return "inline";
  return typeof images === "object" && images.allow.includes(url.hostname) ? "inline" : "link";
}

function ImageLink({ src, alt }: { readonly src: string; readonly alt: string }): ReactElement {
  const { t } = useTranslation();
  const host = webUrl(src, globalThis.location.href)?.hostname ?? "";
  return (
    <span
      data-slot="markdown-image"
      className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-md border border-border bg-fill-subtle px-2 py-1 text-xs text-text-secondary"
    >
      <HugeiconsIcon
        icon={Image01Icon}
        strokeWidth={1.5}
        className="size-3.5 shrink-0"
        aria-hidden
      />
      {alt === "" ? null : <span className="text-text">{alt}</span>}
      <span className="font-mono">{host}</span>
      <a href={src} target="_blank" rel={REL} className={LINK}>
        {t(($) => $.content.openImage)}
      </a>
    </span>
  );
}

function imageComponent(images: MarkdownImages): Components["img"] {
  return function MarkdownImage({ src, alt }) {
    if (typeof src !== "string") return null;
    const show = imageShow(src, images);
    if (show === "inline")
      return (
        <img
          src={src}
          alt={alt ?? ""}
          referrerPolicy="no-referrer"
          className="max-w-full rounded-md border border-border"
        />
      );
    if (show === "link") return <ImageLink src={src} alt={alt ?? ""} />;
    return alt === undefined || alt === "" ? null : <span>{alt}</span>;
  };
}

const COMPONENTS: Components = {
  h1: ({ children }) => <h2 className="text-lg font-semibold text-text-strong">{children}</h2>,
  h2: ({ children }) => <h3 className="text-base font-semibold text-text-strong">{children}</h3>,
  h3: ({ children }) => <h4 className="text-sm font-semibold text-text-strong">{children}</h4>,
  h4: ({ children }) => <h5 className="text-sm font-medium text-text-strong">{children}</h5>,
  h5: ({ children }) => <h6 className="text-sm font-medium text-text-secondary">{children}</h6>,
  h6: ({ children }) => <h6 className="text-xs font-medium text-text-secondary">{children}</h6>,
  p: ({ children }) => <p className={PARAGRAPH}>{children}</p>,
  a: ({ children, href }) =>
    href !== undefined && href !== "" && safeHref(href) !== undefined ? (
      <a href={href} target="_blank" rel={REL} className={LINK}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  strong: ({ children }) => <strong className="font-semibold text-text-strong">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children, className }) => (
    <ul
      className={cn(
        "flex list-disc flex-col gap-1 ps-5 text-sm marker:text-text-tertiary",
        className?.includes("contains-task-list") === true && "list-none ps-0",
      )}
    >
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm marker:text-text-tertiary">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="text-text [&>input]:me-1.5 [&>input]:align-middle">{children}</li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-s-2 border-border-strong ps-3 text-text-secondary">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-border" />,
  code: ({ children, className }) =>
    className?.startsWith("language-") === true ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded-xs bg-fill px-1 py-px font-mono text-xs text-text-strong">
        {children}
      </code>
    ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-md border border-border bg-fill-subtle p-3 font-mono text-xs/5 text-text-strong">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="h-(--table-header-h) border-b border-border px-(--cell-px) text-start text-xs font-medium text-text-secondary">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="h-(--row-h) border-b border-border-subtle px-(--cell-px) text-text tabular-nums">
      {children}
    </td>
  ),
  sup: ({ children }) => (
    <sup
      data-slot="citation-marker"
      className="mx-0.5 rounded-xs bg-fill px-1 font-mono text-[0.6875rem] text-text-secondary tabular-nums"
    >
      {children}
    </sup>
  ),
};

export function MarkdownBody({
  children,
  html,
  citations,
  images,
}: Required<Omit<MarkdownProps, "className">>): ReactElement {
  const components = useMemo(() => ({ ...COMPONENTS, img: imageComponent(images) }), [images]);
  return (
    <Streamdown
      mode="static"
      controls={false}
      linkSafety={{ enabled: false }}
      rehypePlugins={html ? HTML_PLUGINS : SAFE_PLUGINS}
      {...(citations ? { remarkPlugins: CITED_PLUGINS } : {})}
      components={components}
      className="contents"
    >
      {children}
    </Streamdown>
  );
}
