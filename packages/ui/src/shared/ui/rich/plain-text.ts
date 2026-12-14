import { marked } from "marked";

const SPACES = /\s+/g;

function textOfHtml(html: string): string {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  for (const block of body.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, br, tr"))
    block.append(" ");
  return (body.textContent ?? "").replaceAll(SPACES, " ").trim();
}

export function htmlText(html: string): string {
  return textOfHtml(html);
}

export function markdownText(markdown: string): string {
  return textOfHtml(marked.parse(markdown, { async: false }));
}
