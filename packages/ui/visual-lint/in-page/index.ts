import type {
  HoverTarget,
  InspectContext,
  InspectResult,
  Violation,
  VisualLintApi,
} from "../shared.ts";
import { CONTENT_RULES } from "./content.ts";
import { CONTROL_RULES } from "./controls.ts";
import { DATA_RULES } from "./data.ts";
import {
  boxOf,
  collector,
  isShown,
  locate,
  markOf,
  px,
  selectorOf,
  shownAll,
  styleOf,
  visibleText,
} from "./dom.ts";
import type { Rule } from "./dom.ts";
import { LAYOUT_RULES } from "./layout.ts";
import { MEANING_RULES } from "./meaning.ts";
import { railTargets, SHELL_RULES } from "./shell.ts";
import { STYLE_RULES } from "./style.ts";
import { SURFACE_RULES } from "./surface.ts";
import { rowActionsViolation, rowTargets, TABLE_RULES } from "./table.ts";

const RULE_TABLE: Readonly<Record<string, Rule>> = {
  ...LAYOUT_RULES,
  ...STYLE_RULES,
  ...CONTENT_RULES,
  ...SHELL_RULES,
  ...TABLE_RULES,
  ...SURFACE_RULES,
  ...CONTROL_RULES,
  ...DATA_RULES,
  ...MEANING_RULES,
};

const TRACKED: Readonly<Record<string, readonly string[]>> = {
  color: ["color"],
  "background-color": ["background-color", "background"],
  "background-image": ["background-image", "background"],
  "border-top-color": ["border-color", "border", "border-top-color", "border-top"],
  "box-shadow": ["box-shadow"],
  opacity: ["opacity"],
  transform: ["transform"],
  translate: ["translate", "transform"],
  scale: ["scale", "transform"],
  "outline-color": ["outline-color", "outline"],
};

const HOVER_MARK = "data-visual-lint-hover";
const PRESS_MARK = "data-visual-lint-press";
const TRACKED_CHILDREN = 12;
const PRESS_PROPERTIES = ["scale", "transform", "translate"];
const snapshots = new Map<number, readonly Readonly<Record<string, string>>[]>();
const pressRest = new Map<number, string>();

async function inspect(context: InspectContext): Promise<InspectResult> {
  const roots =
    context.scope === undefined
      ? [document.body]
      : shownAll(document, context.scope, context.selectors.ignore);
  const violations: Violation[] = [];
  const proposals: InspectResult["proposals"][number][] = [];
  const names = Object.keys(RULE_TABLE).filter(
    (name) => context.only === undefined || context.only.includes(name),
  );
  for (const root of roots) {
    const { lint, violations: found, proposals: proposed } = collector(context, root);
    for (const name of names) await RULE_TABLE[name]?.(lint);
    violations.push(...found);
    proposals.push(...proposed);
  }
  return { violations, proposals };
}

function inViewport(element: Element): { x: number; y: number } | undefined {
  const box = boxOf(element);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return undefined;
  const hit = document.elementFromPoint(x, y);
  return hit !== null && (hit === element || element.contains(hit)) ? { x, y } : undefined;
}

function signatureOf(element: Element): string {
  return [
    element.tagName,
    element.getAttribute("role"),
    element.getAttribute("data-slot"),
    element.getAttribute("class"),
  ].join("|");
}

function hoverTargets(selector: string, limit: number): HoverTarget[] {
  const seen = new Set<string>();
  const targets: HoverTarget[] = [];
  for (const element of document.querySelectorAll(selector)) {
    if (targets.length >= limit) break;
    if (
      !isShown(element, "[data-visual-lint-ignore]") ||
      element.matches(":disabled, [aria-disabled=true]")
    )
      continue;
    const signature = signatureOf(element);
    if (seen.has(signature)) continue;
    const point = inViewport(element);
    if (point === undefined) continue;
    seen.add(signature);
    const index = targets.length;
    element.setAttribute(HOVER_MARK, String(index));
    targets.push({ index, selector: selectorOf(element), ...point });
  }
  return targets;
}

function hovered(index: number): Element | null {
  return document.querySelector(`[${HOVER_MARK}="${index}"]`);
}

function stateOf(element: Element): Record<string, string> {
  const style = styleOf(element);
  return Object.fromEntries(
    Object.keys(TRACKED).map((name) => [name, style.getPropertyValue(name)]),
  );
}

function trackedOf(element: Element): Element[] {
  return [element, ...[...element.children].slice(0, TRACKED_CHILDREN)];
}

function captureState(index: number): void {
  const element = hovered(index);
  if (element !== null) snapshots.set(index, trackedOf(element).map(stateOf));
}

function transitioned(element: Element, property: string): boolean {
  const style = styleOf(element);
  const names = style.transitionProperty.split(",").map((name) => name.trim());
  const durations = style.transitionDuration
    .split(",")
    .map((value) => px(value) * (value.trim().endsWith("ms") ? 1 : 1000));
  const covering = new Set(["all", ...(TRACKED[property] ?? [property])]);
  return names.some(
    (name, index) => covering.has(name) && (durations[index % durations.length] ?? 0) > 0,
  );
}

const CURRENT_COLOR = new Set(["outline-color", "border-top-color"]);

function followsColor(
  part: Element,
  name: string,
  after: Readonly<Record<string, string>>,
): boolean {
  return CURRENT_COLOR.has(name) && after[name] === after.color && transitioned(part, "color");
}

function inherits(part: Element, name: string): boolean {
  const parent = part.parentElement;
  return (
    name === "color" &&
    parent !== null &&
    styleOf(parent).color === styleOf(part).color &&
    transitioned(parent, "color")
  );
}

function animating(part: Element, root: Element): boolean {
  for (let node: Element | null = part; node !== null; node = node.parentElement) {
    if (node.getAnimations().some((animation) => animation.playState === "running")) return true;
    if (node === root) return false;
  }
  return false;
}

function hoverViolation(index: number): Violation | undefined {
  const element = hovered(index);
  const before = snapshots.get(index);
  if (element === null || before === undefined) return undefined;
  const parts: string[] = [];
  const instant = trackedOf(element).flatMap((part, position) => {
    const earlier = before[position];
    if (earlier === undefined) return [];
    const after = stateOf(part);
    const changed = Object.keys(TRACKED).filter(
      (name) =>
        earlier[name] !== after[name] &&
        !transitioned(part, name) &&
        !followsColor(part, name, after) &&
        !(part !== element && inherits(part, name)) &&
        !(part !== element && animating(part, element)),
    );
    if (changed.length > 0)
      parts.push(part === element ? "self" : (selectorOf(part).split(" > ").at(-1) ?? ""));
    return changed;
  });
  if (instant.length === 0) return undefined;
  return {
    rule: "transition.missing",
    message: `Hover changes ${[...new Set(instant)].join(", ")} instantly; add a transition (80–160ms)`,
    selector: selectorOf(element),
    rect: boxOf(element),
    mark: markOf(element),
    detail: {
      properties: [...new Set(instant)].join(", "),
      parts: parts.join(", "),
      transitionProperty: styleOf(element).transitionProperty,
      duration: styleOf(element).transitionDuration,
    },
  };
}

function pressSignature(element: Element): string {
  return [
    element.getAttribute("data-variant") ?? "",
    element.getAttribute("data-size") ?? "",
    element.tagName,
  ].join("|");
}

function pressTargets(selector: string, limit: number): HoverTarget[] {
  const seen = new Set<string>();
  const targets: HoverTarget[] = [];
  pressRest.clear();
  document
    .querySelectorAll(`[${PRESS_MARK}]`)
    .forEach((element) => element.removeAttribute(PRESS_MARK));
  for (const element of document.querySelectorAll(selector)) {
    if (targets.length >= limit) break;
    if (!isShown(element, "[data-visual-lint-ignore]") || element.matches(":disabled")) continue;
    const signature = pressSignature(element);
    if (seen.has(signature)) continue;
    const point = inViewport(element);
    if (point === undefined) continue;
    seen.add(signature);
    const index = targets.length;
    element.setAttribute(PRESS_MARK, String(index));
    pressRest.set(index, pressState(index));
    targets.push({ index, selector: selectorOf(element), ...point });
  }
  return targets;
}

function pressed(index: number): Element | null {
  return document.querySelector(`[${PRESS_MARK}="${index}"]`);
}

function pressState(index: number): string {
  const element = pressed(index);
  if (element === null) return "";
  const style = styleOf(element);
  return PRESS_PROPERTIES.map((name) => style.getPropertyValue(name)).join("|");
}

function pressViolations(states: Readonly<Record<number, string>>): Violation[] {
  const entries = [...pressRest.entries()].map(([index, rest]) => ({
    index,
    element: pressed(index),
    moves: states[index] !== undefined && states[index] !== rest,
  }));
  if (!entries.some((entry) => entry.moves)) return [];
  return entries.flatMap(({ element, moves }) =>
    element === null || moves
      ? []
      : [
          {
            rule: "transition.press",
            message: `${element.getAttribute("data-variant") ?? "This"} button does not move on press while other buttons scale`,
            selector: selectorOf(element),
            rect: boxOf(element),
            mark: markOf(element),
          },
        ],
  );
}

function tooltipShown(selector: string): boolean {
  return shownAll(document, selector, "[data-visual-lint-ignore]").some(
    (tooltip) => visibleText(tooltip) !== "",
  );
}

function menuTriggers(context: InspectContext, limit: number): HoverTarget[] {
  const { menuTrigger, popupTrigger, ignore } = context.selectors;
  const main = context.selectors.main;
  return shownAll(document, `${menuTrigger}, ${popupTrigger}`, ignore)
    .filter((element) => element.getAttribute("aria-expanded") !== "true")
    .sort((a, b) => Number(a.closest(main) === null) - Number(b.closest(main) === null))
    .map((element) => ({ element, point: inViewport(element) }))
    .filter(
      (entry): entry is { element: Element; point: { x: number; y: number } } =>
        entry.point !== undefined,
    )
    .slice(0, limit)
    .map(({ element, point }, index) => ({
      index,
      selector: `${selectorOf(element)} (${element.getAttribute("aria-label") ?? visibleText(element).slice(0, 30)})`,
      ...point,
    }));
}

function frame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

const SETTLE_LIMIT_MS = 5000;
const LAYOUT_PROBES = 1500;

function layoutPrint(): string {
  const looping = document
    .getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime === Infinity)
    .flatMap((animation) => {
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
      return target === null ? [] : [target];
    });
  return [...document.querySelectorAll("main *")]
    .filter((element) => !looping.some((target) => target.contains(element)))
    .slice(0, LAYOUT_PROBES)
    .map((element) => {
      const box = element.getBoundingClientRect();
      return `${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)},${Math.round(box.height)}`;
    })
    .join(";");
}

async function finishAnimations(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await frame();
    await frame();
    const running = document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === "running" &&
          animation.effect?.getComputedTiming().endTime !== Infinity,
      );
    if (running.length === 0) return;
    running.forEach((animation) => animation.finish());
  }
}

async function settle(quietMs = 0): Promise<void> {
  await document.fonts.ready;
  await finishAnimations();
  const start = performance.now();
  let print = layoutPrint();
  let still = start;
  while (performance.now() - still < quietMs && performance.now() - start < SETTLE_LIMIT_MS) {
    await frame();
    const next = layoutPrint();
    if (next === print) continue;
    print = next;
    still = performance.now();
    await finishAnimations();
  }
}

const api: VisualLintApi = {
  inspect,
  hoverTargets,
  captureState,
  hoverViolation,
  pressTargets,
  pressState,
  pressViolations,
  railTargets,
  tooltipShown,
  menuTriggers,
  rowTargets,
  rowActionsViolation,
  settle,
  locate,
};

window.__admigoVisualLint = api;
