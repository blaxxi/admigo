import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { ENTITY_HUES } from "@/shared/config";
import { LocaleProvider, useFormat } from "@/shared/i18n";
import { Amount, CountBadge, FlowNumber, Meter, StatusText, Tag } from "@/shared/ui/data";
import { CopyButton, EntityAvatar, StatusGlyph } from "@/shared/ui/identity";
import { Kbd, TooltipProvider } from "@/shared/ui/shadcn";
import "../../../src/app/styles/styles.css";
import { avatarFindings, portraitFindings, scaleFindings } from "../../gates";

const SCHEMES = ["light", "dark"] as const;
const SIZES = [16, 20, 24] as const;
const ROW_TEXT_PX = 13;
const TAG_PX = 20;

function Primitives() {
  return (
    <TooltipProvider>
      <div data-testid="sheet" className="flex flex-col gap-4 bg-background p-4">
        <div className="flex items-center gap-2">
          {SIZES.map((size) => (
            <EntityAvatar
              key={`p${size}`}
              name="Joséphine Charrier"
              hueKey="p"
              shape="person"
              size={size}
            />
          ))}
          {SIZES.map((size) => (
            <EntityAvatar key={`t${size}`} name="Halo lamp" hueKey="t" shape="thing" size={size} />
          ))}
        </div>
        <div className="flex items-center gap-2">
          {ENTITY_HUES.map((hue) => (
            <Tag key={hue} label={hue} hue={hue} />
          ))}
        </div>
        <div className="flex items-center gap-4">
          <StatusText kind="half" hue="blue" label="Paid" />
          <StatusText kind="slashed" hue="neutral" label="Cancelled" />
          <StatusText kind="check" hue="green" label="Shipped" variant="tag" />
          <StatusGlyph kind="dashed" hue="amber" />
        </div>
        <div className="flex items-center gap-4 text-sm text-text-strong">
          <Amount value={221939} />
          <Amount value={-12} />
          <span className="text-xl font-semibold">
            <Amount value={553.58} dimCents currency />
          </span>
          <Meter value={0.692} label="Share" />
          <Kbd>⌘K</Kbd>
          <CopyButton value="INV-1" label="Copy" copiedLabel="Copied" />
        </div>
      </div>
    </TooltipProvider>
  );
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
});

describe("primitives sheet", () => {
  it.each(SCHEMES)(
    "should_stay_on_the_scale_and_fit_avatars_when_rendered (%s)",
    async (scheme) => {
      document.documentElement.classList.toggle("dark", scheme === "dark");
      await document.fonts.ready;
      const screen = await render(
        <LocaleProvider>
          <Primitives />
        </LocaleProvider>,
      );
      await expect.element(screen.getByTestId("sheet")).toBeVisible();
      const sheet = screen.getByTestId("sheet").element();

      expect(scaleFindings(sheet)).toEqual([]);
      expect(avatarFindings(sheet)).toEqual([]);
      expect(portraitFindings(sheet)).toEqual([]);
    },
  );

  it("should_draw_tags_20px_tall_with_13px_status_text", async () => {
    const screen = await render(
      <LocaleProvider>
        <Primitives />
      </LocaleProvider>,
    );
    await expect.element(screen.getByTestId("sheet")).toBeVisible();
    const sheet = screen.getByTestId("sheet").element();

    for (const tag of sheet.querySelectorAll('[data-slot="tag"]')) {
      expect(tag.getBoundingClientRect().height).toBe(TAG_PX);
    }
    for (const status of sheet.querySelectorAll('[data-slot="status-text"]')) {
      expect(Number.parseFloat(getComputedStyle(status).fontSize)).toBe(ROW_TEXT_PX);
      expect(getComputedStyle(status).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    }
  });

  it("should_dim_the_cents_and_write_a_true_minus_when_showing_amounts", async () => {
    const screen = await render(
      <LocaleProvider>
        <Primitives />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText("−$12.00")).toBeInTheDocument();
    const cents = screen.getByText(".58").element();
    expect(getComputedStyle(cents).color).not.toBe(
      getComputedStyle(cents.parentElement ?? cents).color,
    );
  });

  it("should_draw_a_visible_group_gap_when_the_format_is_european", async () => {
    const SIZE_PX = 28;
    const MIN_GAP_EM = 0.2;
    function Grouped() {
      const format = useFormat();
      return (
        <span data-testid="grouped" style={{ fontSize: SIZE_PX }}>
          {format.number(41995)}
        </span>
      );
    }
    await document.fonts.ready;
    const screen = await render(
      <LocaleProvider format={{ locale: "fr-FR" }}>
        <Grouped />
      </LocaleProvider>,
    );
    await expect.element(screen.getByTestId("grouped")).toBeInTheDocument();

    const text = screen.getByTestId("grouped").element().firstChild;
    if (text === null) throw new Error("no text");
    const range = document.createRange();
    range.setStart(text, 2);
    range.setEnd(text, 3);
    expect(range.getBoundingClientRect().width).toBeGreaterThanOrEqual(SIZE_PX * MIN_GAP_EM);
  });

  it.each([
    ["flow number", <FlowNumber key="flow" value={41995} />],
    ["count badge", <CountBadge key="badge" value={41995} />],
  ])(
    "should_draw_a_visible_group_gap_in_animated_numbers_when_the_format_is_european (%s)",
    async (_name, number) => {
      const SIZE_PX = 28;
      const MIN_GAP_EM = 0.2;
      await document.fonts.ready;
      const screen = await render(
        <LocaleProvider format={{ locale: "fr-FR" }}>
          <span data-testid="flow" style={{ fontSize: SIZE_PX }}>
            {number}
          </span>
        </LocaleProvider>,
      );
      await expect.element(screen.getByTestId("flow")).toBeInTheDocument();

      const flow = screen.getByTestId("flow").element().querySelector("number-flow-react");
      await expect.poll(() => flow?.shadowRoot?.querySelector('[part~="group"]')).toBeTruthy();
      const group = flow?.shadowRoot?.querySelector('[part~="group"]');
      const size = Number.parseFloat(getComputedStyle(group ?? document.body).fontSize);
      expect(group?.getBoundingClientRect().width).toBeGreaterThanOrEqual(size * MIN_GAP_EM);
    },
  );

  it("should_keep_grouping_and_a_trailing_currency_when_the_format_is_european", async () => {
    const screen = await render(
      <LocaleProvider format={{ locale: "fr-FR", currency: "USD" }}>
        <span data-testid="amount">
          <Amount value={41995} dimCents />
        </span>
      </LocaleProvider>,
    );

    const amount = screen.getByTestId("amount");
    await expect.element(amount).toBeInTheDocument();
    expect(amount.element().textContent?.replace(/[\u202f\u00a0]/gu, " ")).toBe("41 995,00 $US");
    const cents = screen.getByText(",00").element();
    expect(getComputedStyle(cents).color).not.toBe(
      getComputedStyle(cents.parentElement ?? cents).color,
    );
  });
});

describe("huge counts", () => {
  const HUGE = 541_232_286_615_744;
  const EXACT = "541,232,286,615,744";

  it("should_show_a_huge_count_badge_compact_with_the_exact_value_in_its_tooltip_and_name", async () => {
    const screen = await render(
      <LocaleProvider format={{ locale: "en-US" }}>
        <CountBadge value={HUGE} />
      </LocaleProvider>,
    );
    const badge = screen.container.querySelector<HTMLElement>('[data-slot="count-badge"]');

    expect(badge?.title).toBe(EXACT);
    expect(badge?.querySelector(".sr-only")?.textContent).toBe(EXACT);
    expect(badge?.querySelector('[aria-hidden="true"]')?.textContent).toBe("541.2T");
  });

  it("should_keep_an_ordinary_count_badge_exact", async () => {
    const ORDINARY = 41_995;
    const screen = await render(
      <LocaleProvider format={{ locale: "en-US" }}>
        <CountBadge value={ORDINARY} />
      </LocaleProvider>,
    );
    const badge = screen.container.querySelector<HTMLElement>('[data-slot="count-badge"]');

    expect(badge?.title).toBe("");
    expect(badge?.querySelector("number-flow-react")).not.toBeNull();
  });
});
