import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { SegmentedControl, Tabs } from "../../src";
import { Button } from "../../src/shared/ui/shadcn";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const HUB = [
  { value: "users", label: "Users", count: 1204 },
  { value: "groups", label: "Groups", count: 12 },
  { value: "leads", label: "Business leads", count: 0 },
];
const RANGES = [
  { value: "7", label: "7D", title: "Last 7 days" },
  { value: "30", label: "30D", title: "Last 30 days" },
  { value: "90", label: "90D", title: "Last 90 days" },
];

afterEach(() => cleanup());

async function show(
  node: React.ReactNode,
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  await page.viewport(viewport.width, viewport.height);
  await renderWithProviders(<div style={{ padding: 16 }}>{node}</div>);
}

describe("Tabs", () => {
  it("should_switch_panels_and_show_counts", async () => {
    await show(
      <Tabs label="Users hub" items={HUB} defaultValue="users">
        {(value) => <p>{`Panel ${value}`}</p>}
      </Tabs>,
    );

    await expect.element(page.getByText("Panel users")).toBeVisible();
    await expect.element(page.getByRole("tab", { name: /Groups/ })).toHaveTextContent("Groups12");
    expect(page.getByRole("tab", { name: /Users/ }).element().textContent).toBe("Users1,204");
    await page.getByRole("tab", { name: /Groups/ }).click();
    await expect.element(page.getByText("Panel groups")).toBeVisible();
    await expect
      .element(page.getByRole("tab", { name: /Groups/ }))
      .toHaveAttribute("aria-selected", "true");
  });

  it("should_move_between_tabs_with_the_arrow_keys", async () => {
    await show(<Tabs label="Users hub" items={HUB} defaultValue="users" />);

    page.getByRole("tab", { name: /Users/ }).element().focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("tab", { name: /Groups/ })).toHaveFocus();
  });

  it("should_work_controlled", async () => {
    function Controlled() {
      const [value, setValue] = useState("groups");
      return (
        <>
          <Tabs label="Users hub" items={HUB} value={value} onValueChange={setValue} />
          <output>{value}</output>
        </>
      );
    }
    await show(<Controlled />);

    await page.getByRole("tab", { name: /Business leads/ }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("leads");
  });

  it("should_render_link_tabs_as_navigation_for_hub_pages", async () => {
    await show(
      <Tabs
        label="Users hub"
        value="groups"
        items={[
          { value: "users", label: "Users", href: "/users" },
          { value: "groups", label: "Groups", count: 12, href: "/groups" },
        ]}
      />,
    );

    const nav = page.getByRole("navigation", { name: "Users hub" });
    await expect.element(nav).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: /Users/ }))
      .toHaveAttribute("href", "/users");
    await expect
      .element(page.getByRole("link", { name: /Groups/ }))
      .toHaveAttribute("aria-current", "page");
  });
});

describe("SegmentedControl", () => {
  it("should_match_the_control_height_and_text_size_of_a_button", async () => {
    await show(
      <div style={{ display: "flex", gap: 8 }}>
        <SegmentedControl label="Brand" options={RANGES} defaultValue="30" />
        <Button variant="outline">Export</Button>
      </div>,
    );
    const segmented = page.getByRole("group", { name: "Brand" }).element();
    const button = page.getByRole("button", { name: "Export" }).element();
    const option = page.getByRole("button", { name: "30D" }).element();

    expect(segmented.getBoundingClientRect().height).toBe(button.getBoundingClientRect().height);
    expect(getComputedStyle(option).fontSize).toBe(getComputedStyle(button).fontSize);
  });

  it("should_mark_an_option_whose_value_is_empty_as_picked", async () => {
    await show(
      <SegmentedControl
        label="Brand"
        options={[
          { value: "", label: "Both" },
          { value: "north", label: "North" },
        ]}
        value=""
      />,
    );

    await expect
      .element(page.getByRole("button", { name: "Both" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("should_pick_one_option_and_report_it", async () => {
    function Picker() {
      const [value, setValue] = useState("30");
      return (
        <>
          <SegmentedControl label="Range" options={RANGES} value={value} onValueChange={setValue} />
          <output>{value}</output>
        </>
      );
    }
    await show(<Picker />);

    await expect
      .element(page.getByRole("button", { name: "30D" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(page.getByRole("button", { name: "90D" }))
      .toHaveAttribute("title", "Last 90 days");
    await page.getByRole("button", { name: "90D" }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("90");
    await page.getByRole("button", { name: "90D" }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("90");
  });

  it("should_work_uncontrolled", async () => {
    await show(
      <SegmentedControl
        label="Chart"
        defaultValue="day"
        options={[
          { value: "day", label: "Per day" },
          { value: "total", label: "Running total" },
        ]}
      />,
    );

    await page.getByRole("button", { name: "Running total" }).click();
    await expect
      .element(page.getByRole("button", { name: "Running total" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("should_fit_a_phone_and_pass_axe_in_light_and_dark", async () => {
    await show(
      <>
        <Tabs label="Users hub" items={HUB} defaultValue="users" />
        <SegmentedControl label="Range" options={RANGES} defaultValue="30" />
      </>,
      PHONE,
    );
    await expect.element(page.getByRole("tablist")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);

    const light = await axeViolations();
    document.documentElement.classList.add("dark");
    try {
      expect({ light, dark: await axeViolations() }).toEqual({ light: [], dark: [] });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});
