import type { HoverTarget, InspectContext } from "../shared.ts";
import {
  bottom,
  boxOf,
  isHitArea,
  isShown,
  leaves,
  mainOf,
  oklch,
  rowsOf,
  selectorOf,
  shownAll,
  styleOf,
  textNodes,
  textBox,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";

const RAIL_ITEMS = "a[href], button, [role=button], input";

function breadcrumbs(lint: Lint): void {
  const { context } = lint;
  if (context.pageKind === "dashboard" || context.pageKind === "auth") return;
  const main = mainOf(context) ?? document.body;
  if (shownAll(main, context.selectors.breadcrumbs, context.selectors.ignore).length === 0)
    lint.report(
      "structure.breadcrumbs",
      boxOf(main),
      `${context.pageKind} page has no breadcrumbs`,
    );
}

function attribution(lint: Lint): void {
  const { context } = lint;
  const links = [...document.querySelectorAll(context.selectors.attribution)];
  const required =
    context.sidebar === "expanded"
      ? links.filter((link) => isShown(link, context.selectors.ignore))
      : links;
  if (required.length === 0)
    lint.report(
      "structure.attribution",
      { x: 0, y: 0, width: innerWidth, height: innerHeight },
      context.sidebar === "expanded"
        ? "No visible Admigo attribution link"
        : "No Admigo attribution link in the page",
    );
}

function userCard(lint: Lint): void {
  const { context } = lint;
  if (context.sidebar !== "expanded") return;
  const { ignore, sidebarFooter, avatar } = context.selectors;
  for (const footer of shownAll(document, sidebarFooter, ignore)) {
    for (const face of shownAll(footer, avatar, ignore)) {
      const card = face.closest("button, a, [role=button]") ?? face.parentElement;
      if (card === null || card.hasAttribute("data-name-only")) continue;
      const lines = rowsOf(
        textNodes(card, ignore)
          .filter((node) => !face.contains(node))
          .map(textBox)
          .filter((box) => box !== undefined),
        (box) => box,
      );
      if (lines.length < 2)
        lint.report(
          "sidebar.user-card",
          card,
          `User card shows ${lines.length} line of text; add a secondary line such as the email or role`,
          { lines: lines.length },
        );
    }
  }
}

function railOf(context: InspectContext): Element | undefined {
  if (context.sidebar !== "collapsed") return undefined;
  return shownAll(document, context.selectors.rail, context.selectors.ignore)[0];
}

function railItems(context: InspectContext): Element[] {
  const rail = railOf(context);
  if (rail === undefined) return [];
  return shownAll(rail, RAIL_ITEMS, context.selectors.ignore).filter(
    (item) => item.parentElement?.closest(RAIL_ITEMS) == null && !isHitArea(item),
  );
}

function railItem(lint: Lint): void {
  const size = lint.context.thresholds.railItem;
  for (const item of railItems(lint.context)) {
    const box = boxOf(item);
    if (Math.abs(box.width - size) > 1 || Math.abs(box.height - size) > 1)
      lint.report(
        "sidebar.rail-item",
        item,
        `Rail item is ${Math.round(box.width)}×${Math.round(box.height)}px, expected ${size}×${size}px`,
        {
          width: Math.round(box.width),
          height: Math.round(box.height),
        },
      );
  }
}

function groupOf(item: Element): Element | null {
  return item.closest(
    "[data-slot=sidebar-group], [data-sidebar=group], [data-slot=sidebar-header], [data-slot=sidebar-footer], ul",
  );
}

function railGap(lint: Lint): void {
  const { railGap: within, railGroupGap: between } = lint.context.thresholds;
  const items = railItems(lint.context).sort((a, b) => boxOf(a).y - boxOf(b).y);
  items.slice(1).forEach((item, index) => {
    const previous = items[index];
    if (previous === undefined) return;
    const gap = boxOf(item).y - bottom(boxOf(previous));
    const { sidebarFooter } = lint.context.selectors;
    if (item.closest(sidebarFooter) !== null && previous.closest(sidebarFooter) === null) return;
    const sameGroup = groupOf(item) === groupOf(previous);
    const limit = sameGroup ? within : between;
    if (gap > limit + 0.5)
      lint.report(
        "sidebar.rail-gap",
        { x: boxOf(item).x, y: bottom(boxOf(previous)), width: boxOf(item).width, height: gap },
        `${Math.round(gap)}px gap between rail items${sameGroup ? "" : " across groups"}, the limit is ${limit}px`,
        { gap: Math.round(gap) },
      );
  });
}

function railDot(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const item of railItems(lint.context)) {
    const hasText = textNodes(item, ignore).some((node) => (textBox(node)?.width ?? 0) > 0);
    const glyphs = leaves(item, { ignore });
    if (!hasText && glyphs.length > 0 && glyphs.every((box) => box.width <= 10 && box.height <= 10))
      lint.report(
        "sidebar.rail-dot",
        item,
        "Collapsed item shows only a small dot; give it an icon or hide it in the rail",
      );
  }
}

function railLoud(lint: Lint): void {
  const rail = railOf(lint.context);
  if (rail === undefined) return;
  for (const element of shownAll(rail, "*", lint.context.selectors.ignore)) {
    const color = oklch(styleOf(element).backgroundColor);
    const box = boxOf(element);
    if (
      color.alpha > 0.5 &&
      color.c >= 0.06 &&
      box.width * box.height >= 256 &&
      !element.matches("[aria-current], [data-active=true]")
    )
      lint.report(
        "sidebar.rail-loud",
        element,
        `Saturated ${Math.round(box.width)}×${Math.round(box.height)}px tile in the rail (chroma ${color.c.toFixed(2)})`,
      );
  }
}

export function railTargets(context: InspectContext): HoverTarget[] {
  return railItems(context).map((item, index) => {
    const box = boxOf(item);
    item.setAttribute("data-visual-lint-rail", String(index));
    return {
      index,
      selector:
        `${selectorOf(item)} (${visibleText(item) || item.getAttribute("aria-label") || ""})`.trim(),
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    };
  });
}

export const SHELL_RULES: Readonly<Record<string, Rule>> = {
  "structure.breadcrumbs": breadcrumbs,
  "structure.attribution": attribution,
  "sidebar.user-card": userCard,
  "sidebar.rail-item": railItem,
  "sidebar.rail-gap": railGap,
  "sidebar.rail-dot": railDot,
  "sidebar.rail-loud": railLoud,
};
