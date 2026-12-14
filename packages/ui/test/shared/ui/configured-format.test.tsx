import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { Delta } from "@/shared/ui/blocks";
import { FlowNumber, Meter, Progress } from "@/shared/ui/data";
import { LocaleProvider } from "@/shared/i18n";

const PLAIN = { locale: "de-DE", numberGrouping: false } as const;

function shown(children: ReactElement) {
  return render(
    <LocaleProvider format={PLAIN}>
      <span data-testid="shown">{children}</span>
    </LocaleProvider>,
  );
}

afterEach(() => cleanup());

describe("configured formats in number parts", () => {
  it.each([
    ["an animated number", <FlowNumber key="flow" value={41995} />, "41995"],
    [
      "a progress caption",
      <Progress key="done" value={1200} max={41995} label="Sent" />,
      "1200/41995",
    ],
    ["a meter", <Meter key="meter" value={0.125} label="Share" />, "12,5 %"],
    [
      "a difference",
      <Delta key="delta" value={44000} previous={30000} mode="absolute" />,
      "+14000",
    ],
  ])("should_write_%s_by_the_configured_locale_and_grouping", async (_name, part, text) => {
    const screen = await shown(part);

    await expect
      .poll(() =>
        screen
          .getByTestId("shown")
          .element()
          .textContent?.replace(/[\u00a0\u202f]/gu, " "),
      )
      .toContain(text);
  });
});
