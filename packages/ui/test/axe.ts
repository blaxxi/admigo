import axe from "axe-core";
import { expect } from "vitest";
import { commands } from "vitest/browser";

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const MAX_SETTLE_ROUNDS = 20;
const NO_MOTION =
  "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}";

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function runningAnimations(): Animation[] {
  return document
    .getAnimations()
    .filter(
      (animation) =>
        animation.playState !== "finished" &&
        animation.effect?.getComputedTiming().endTime !== Infinity,
    );
}

async function settleAnimations(): Promise<void> {
  for (let round = 0; round < MAX_SETTLE_ROUNDS; round += 1) {
    await nextFrame();
    await nextFrame();
    const running = runningAnimations();
    if (running.length === 0) return;
    running.forEach((animation) => animation.finish());
  }
  const left = runningAnimations().map((animation) =>
    animation instanceof CSSTransition
      ? `transition ${animation.transitionProperty}`
      : animation instanceof CSSAnimation
        ? `animation ${animation.animationName}`
        : "script animation",
  );
  throw new Error(
    `Animations kept starting after ${MAX_SETTLE_ROUNDS} rounds: ${left.join(", ")}.`,
  );
}

export async function axeViolations(): Promise<string[]> {
  const style = document.createElement("style");
  style.textContent = NO_MOTION;
  document.head.append(style);
  try {
    await settleAnimations();
    const results = await axe.run(document.body, { runOnly: { type: "tag", values: WCAG_AA } });
    return results.violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => `${node.target.join(" ")} ${node.failureSummary ?? ""}`).join(" | ")}`,
    );
  } finally {
    style.remove();
  }
}

export async function axeInBothSchemes(): Promise<Readonly<Record<"light" | "dark", string[]>>> {
  const light = await axeViolations();
  await commands.emulateColorScheme("dark");
  await expect.poll(() => document.documentElement.classList.contains("dark")).toBe(true);
  try {
    return { light, dark: await axeViolations() };
  } finally {
    await commands.emulateColorScheme("light");
  }
}
