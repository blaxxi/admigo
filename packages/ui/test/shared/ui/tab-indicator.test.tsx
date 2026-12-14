import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { LocaleProvider } from "@/shared/i18n";
import { Tabs } from "@/shared/ui/blocks";
import "../../../src/app/styles/styles.css";

const LABEL_SLACK = 2;
const EDGE_SLACK = 1;
const COUNTS = [undefined, 8, 40, 500] as const;

interface Span {
  readonly left: number;
  readonly right: number;
}

function textRects(root: Node): DOMRect[] {
  const rects: DOMRect[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Element) {
      if (node.shadowRoot !== null) rects.push(...textRects(node.shadowRoot));
      continue;
    }
    const parent = node.parentElement;
    if (node.textContent?.trim() === "" || parent?.closest(".sr-only") != null) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width > 0) rects.push(rect);
  }
  return rects;
}

function labelOf(tab: Element): Span {
  const rects = textRects(tab);
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    right: Math.max(...rects.map((rect) => rect.right)),
  };
}

function indicatorOf(tab: Element): Span {
  const box = tab.getBoundingClientRect();
  const style = getComputedStyle(tab);
  const after = getComputedStyle(tab, "::after");
  const left = box.left + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(after.left);
  return { left, right: left + Number.parseFloat(after.width) };
}

async function activeTab(count: number | undefined): Promise<Element> {
  const screen = await render(
    <LocaleProvider format={{ locale: "en-US" }}>
      <Tabs
        label="Order views"
        defaultValue="open"
        items={[
          { value: "all", label: "All orders" },
          { value: "open", label: "Open orders", ...(count === undefined ? {} : { count }) },
        ]}
      />
    </LocaleProvider>,
  );
  const tab = screen.getByRole("tab", { name: /Open orders/ });
  await expect.element(tab).toBeVisible();
  if (count !== undefined)
    await expect.poll(() => tab.element().textContent).toContain(String(count));
  return tab.element();
}

afterEach(() => cleanup());

describe("tab underline", () => {
  it.each(COUNTS)("should_span_exactly_the_label_when_the_count_is_%s", async (count) => {
    const tab = await activeTab(count);

    const label = labelOf(tab);
    const indicator = indicatorOf(tab);
    expect(Math.abs(indicator.left - label.left)).toBeLessThanOrEqual(EDGE_SLACK);
    expect(indicator.right - label.right).toBeLessThanOrEqual(LABEL_SLACK);
    expect(label.right - indicator.right).toBeLessThanOrEqual(EDGE_SLACK);
  });
});
