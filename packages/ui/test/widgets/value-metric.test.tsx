import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Metric } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

afterEach(() => cleanup());

async function show(
  node: React.ReactNode,
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  await page.viewport(viewport.width, viewport.height);
  await renderWithProviders(<div style={{ padding: 16, inlineSize: 320 }}>{node}</div>);
}

function tile(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="value-metric"]');
  if (element === null) throw new Error("No metric.");
  return element;
}

function delta(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="delta"]');
}

describe("Metric fed by values", () => {
  it("should_lead_the_change_with_an_arrow_of_its_direction", async () => {
    await show(
      <Metric label="Answers" value={90} previous={120} delta={{ arrow: true, digits: 0 }} />,
    );

    await expect.poll(() => delta()?.querySelector('[data-slot="delta-arrow"]')).not.toBeNull();
    const shown = delta()?.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(shown?.textContent).toBe("25%");
    expect(delta()?.querySelector(".sr-only")?.textContent).toBe("−25%");
    expect(delta()?.dataset.trend).toBe("down");
  });

  it("should_keep_the_sign_beside_a_diagonal_arrow_when_asked", async () => {
    await show(
      <Metric
        label="Answers"
        value={150}
        previous={90}
        delta={{ arrow: "diagonal", sign: "always", digits: 0 }}
      />,
    );

    await expect.poll(() => delta()?.querySelector('[data-slot="delta-arrow"]')).not.toBeNull();
    const shown = delta()?.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(shown?.textContent).toBe("+67%");
    expect(delta()?.querySelector('[data-slot="delta-arrow"]')?.getAttribute("data-arrow")).toBe(
      "diagonal",
    );
  });

  it("should_write_a_true_minus_beside_a_falling_arrow_with_the_sign", async () => {
    await show(
      <Metric
        label="Answers"
        value={86}
        previous={100}
        delta={{ arrow: true, sign: "always", digits: 0 }}
      />,
    );

    await expect.poll(() => delta()?.querySelector('[data-slot="delta-arrow"]')).not.toBeNull();
    expect(delta()?.querySelector<HTMLElement>('[aria-hidden="true"]')?.textContent).toBe("−14%");
  });

  it("should_show_the_value_its_change_and_the_previous_value", async () => {
    await show(<Metric label="Revenue" value={1500} previous={1200} format="money" />);

    await expect.element(page.getByText("Revenue")).toBeVisible();
    expect(tile().textContent).toContain("$1,500");
    expect(delta()?.textContent).toBe("+25.0%");
    expect(delta()?.dataset.tone).toBe("good");
    expect(delta()?.dataset.trend).toBe("up");
    expect(tile().textContent).toContain("vs $1,200.00");
  });

  it("should_paint_a_rise_bad_when_lower_is_better", async () => {
    await show(<Metric label="Refunds" value={30} previous={20} polarity="down-good" />);

    await expect.poll(() => delta()?.dataset.tone).toBe("bad");
    expect(delta()?.dataset.trend).toBe("up");
    expect(delta()?.dataset.polarity).toBe("inverse");
    expect(delta()?.textContent).toBe("+50.0%");
  });

  it("should_show_percentage_points_for_a_share", async () => {
    await show(
      <Metric
        label="Checkout to paid"
        value={0.32}
        previous={0.3}
        format="percent"
        delta="points"
      />,
    );

    await expect.poll(() => delta()?.textContent).toBe("+2.0 pp");
    expect(tile().textContent).toContain("32.0%");
    expect(tile().textContent).toContain("vs 30.0%");
  });

  it("should_mark_a_value_new_when_there_was_nothing_before", async () => {
    await show(<Metric label="Partners" value={4} previous={0} />);

    await expect.poll(() => delta()?.textContent).toBe("New");
  });

  it("should_read_a_dash_with_its_reason_when_a_value_has_no_base", async () => {
    const reason = "No checkouts in this period";
    await show(<Metric label="Checkout to paid" value={null} format="percent" missing={reason} />);

    const dash = page.getByText("—");
    await expect.element(dash).toBeVisible();
    await expect.element(dash).toHaveAttribute("title", reason);
    expect(tile().textContent).toContain(reason);
    expect(tile().textContent).not.toContain("Unknown");
  });

  it("should_read_unknown_for_a_missing_value_never_zero", async () => {
    await show(<Metric label="Hub credits" value={null} previous={120} />);

    await expect.element(page.getByText("Unknown")).toBeVisible();
    expect(tile().textContent).not.toContain("0");
    expect(delta()).toBeNull();
  });

  it("should_show_a_secondary_line_a_hint_a_trend_and_link_the_tile", async () => {
    await show(
      <Metric
        label="Revenue"
        value={1500}
        format="money"
        secondary="+ €120"
        hint="Paid orders, test orders excluded"
        href="/orders"
        trend={[3, 5, 4, 8]}
      />,
    );

    await expect.element(page.getByText("+ €120")).toBeVisible();
    await expect.element(page.getByText("Paid orders, test orders excluded")).toBeVisible();
    await expect.element(page.getByRole("img", { name: /Revenue: 4 points/ })).toBeVisible();
    const link = page.getByRole("link", { name: /Revenue/ });
    await expect.element(link).toHaveAttribute("href", "/orders");
  });

  it("should_tone_the_value_past_a_threshold_and_say_so", async () => {
    await show(
      <Metric
        label="Failed requests"
        value={0.06}
        format="percent"
        thresholds={{ warning: 0.02, danger: 0.05 }}
      />,
    );

    await expect.poll(() => tile().dataset.tone).toBe("danger");
    expect(tile().textContent).toContain("Critical");
  });

  it("should_tone_a_low_value_when_the_threshold_looks_down", async () => {
    await show(
      <Metric
        label="Coverage"
        value={0.4}
        format="percent"
        thresholds={{ warning: 0.5, below: true }}
      />,
    );

    await expect.poll(() => tile().dataset.tone).toBe("warning");
  });

  it("should_format_with_a_function_and_durations", async () => {
    await show(
      <>
        <Metric label="Stock" value={12} format={(value) => `${String(value)} units`} />
        <Metric label="Median answer" value={65_000} format="duration" />
      </>,
    );

    await expect.element(page.getByText("12 units")).toBeVisible();
    await expect.element(page.getByText("1m 5s")).toBeVisible();
  });

  it("should_show_loading_and_error_with_retry", async () => {
    await show(<Metric label="Revenue" value={undefined} />);
    await expect.poll(() => tile().getAttribute("aria-busy")).toBe("true");
    cleanup();

    let retried = 0;
    await show(
      <Metric label="Revenue" value={undefined} status="error" onRetry={() => (retried += 1)} />,
    );
    await expect.element(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    expect(retried).toBe(1);
  });

  it("should_fit_a_phone_and_pass_axe_in_light_and_dark", async () => {
    await show(
      <Metric
        label="Revenue"
        value={1500}
        previous={1200}
        format="money"
        secondary="+ €120"
        trend={[3, 5, 4, 8]}
      />,
      PHONE,
    );
    await expect.element(page.getByText("Revenue")).toBeVisible();
    expect(tile().scrollWidth).toBeLessThanOrEqual(tile().clientWidth);

    const light = await axeViolations();
    document.documentElement.classList.add("dark");
    try {
      expect({ light, dark: await axeViolations() }).toEqual({ light: [], dark: [] });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});
