import { useLocation } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Button, CopyButton, Facts, Hint, JsonViewer, Metric, Status } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const HTML_FILE = "data:text/html,%3Cp%3Esticker%3C%2Fp%3E";

afterEach(() => cleanup());

function Where(): ReactElement {
  const location = useLocation();
  return <output aria-label="Location">{location.href}</output>;
}

describe("Public blocks for custom pages", () => {
  it("should_render_buttons_as_actions_or_links_with_variants", async () => {
    const print = vi.fn();
    await renderWithProviders(
      <div>
        <Button onClick={print}>Print page</Button>
        <Button variant="secondary" disabled>
          Report PDF
        </Button>
        <Button variant="ghost" href={HTML_FILE} download="DESK8LAMP25128028-oak.html">
          HTML
        </Button>
      </div>,
    );

    await userEvent.click(page.getByRole("button", { name: "Print page" }));
    expect(print).toHaveBeenCalledOnce();
    await expect.element(page.getByRole("button", { name: "Report PDF" })).toBeDisabled();
    const link = page.getByRole("link", { name: "HTML" });
    await expect.element(link).toHaveAttribute("download", "DESK8LAMP25128028-oak.html");
    await expect.element(link).toHaveAttribute("href", HTML_FILE);
    expect(link.element().getAttribute("data-slot")).toBe("button");
  });

  it("should_open_an_admin_path_in_place_through_the_router", async () => {
    await renderWithProviders(
      <div>
        <Where />
        <Button variant="ghost" href="/orders?status=paid">
          Paid orders
        </Button>
      </div>,
    );

    const link = page.getByRole("link", { name: "Paid orders" });
    await expect.element(link).toHaveAttribute("href", "/orders?status=paid");
    await userEvent.click(link);

    await expect
      .element(page.getByRole("status", { name: "Location" }))
      .toHaveTextContent("/orders?status=paid");
  });

  it("should_draw_a_link_variant_as_underlined_inline_text_that_opens_in_place", async () => {
    await renderWithProviders(
      <p>
        <Where />
        Fix it on{" "}
        <Button variant="link" href="/sources/4">
          the source page
        </Button>
      </p>,
    );

    const link = page.getByRole("link", { name: "the source page" });
    const look = getComputedStyle(link.element());
    expect(look.textDecorationLine).toBe("underline");
    expect(look.paddingInlineStart).toBe("0px");
    expect(look.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await userEvent.click(link);
    await expect
      .element(page.getByRole("status", { name: "Location" }))
      .toHaveTextContent("/sources/4");
  });

  it("should_show_a_status_with_its_tone_and_explain_it_in_a_hint", async () => {
    await renderWithProviders(
      <p>
        <Status label="Exact" tone="positive" />
        <Hint content="The importer read the model year from column 10.">
          <Status label="Probable" tone="warning" />
        </Hint>
      </p>,
    );

    const exact = page.getByText("Exact");
    await expect.element(exact).toBeVisible();
    expect(exact.element().closest("[data-slot=status-tag]")?.getAttribute("data-hue")).toBe(
      "green",
    );
    await userEvent.hover(page.getByText("Probable"));
    await expect
      .element(page.getByText("The importer read the model year from column 10."))
      .toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_show_json_and_copy_a_value", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    await renderWithProviders(
      <div>
        <JsonViewer label="Raw answer" value={{ serial: "SN-2018-0042", year: 2018 }} />
        <CopyButton value="https://example.test/share/abc" label="Copy link" />
      </div>,
    );

    await expect.element(page.getByText(/SN-2018-0042/u)).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith("https://example.test/share/abc");
  });

  it("should_list_label_value_facts", async () => {
    await renderWithProviders(
      <Facts
        label="Template"
        items={[
          { label: "Template", value: <Status label="Maker" tone="info" /> },
          { label: "Size match", value: "Exact", hint: "Size read from the product label" },
          { label: "EPA", value: null },
        ]}
      />,
    );

    const list = page.getByRole("list", { name: "Template" }).element();
    expect([...list.querySelectorAll("dt")].map((term) => term.textContent)).toEqual([
      "Template",
      "Size match",
      "EPA",
    ]);
    expect(list.querySelectorAll("dd")[2]?.textContent).toBe("Unknown");
  });

  it("should_keep_an_inline_value_at_its_own_width", async () => {
    await renderWithProviders(
      <div className="w-96">
        <Facts
          label="Parcel"
          items={[{ label: "State", value: <Status label="Sold" tone="positive" /> }]}
        />
      </div>,
    );

    const tag = page.getByText("Sold").element().closest<HTMLElement>("[data-slot=status-tag]");
    const cell = tag?.closest("dd")?.getBoundingClientRect();
    expect(tag?.getBoundingClientRect().width ?? 0).toBeLessThan((cell?.width ?? 0) / 2);
  });

  it("should_head_facts_with_a_visible_title", async () => {
    await renderWithProviders(
      <Facts title="Group statistics" items={[{ label: "Sales", value: "12" }]} />,
    );

    await expect.element(page.getByRole("heading", { name: "Group statistics" })).toBeVisible();
    await expect.element(page.getByRole("list", { name: "Group statistics" })).toBeVisible();
  });

  it("should_put_each_label_above_its_value_in_a_stacked_layout", async () => {
    await renderWithProviders(
      <Facts
        label="Request"
        layout="stacked"
        items={[
          { label: "Requested title", value: "Harbor" },
          { label: "Language", value: "EN" },
        ]}
      />,
    );

    const list = page.getByRole("list", { name: "Request" }).element();
    const term = list.querySelector("dt")?.getBoundingClientRect();
    const value = list.querySelector("dd")?.getBoundingClientRect();
    expect(term?.bottom).toBeLessThanOrEqual(value?.top ?? 0);
    expect(term?.left).toBe(value?.left);
  });

  it("should_show_a_text_value_in_a_metric_tile", async () => {
    await renderWithProviders(<Metric label="Template" value="Maker" hint="Ford 2018 template" />);

    await expect.element(page.getByText("Maker")).toBeVisible();
    await expect.element(page.getByText("Ford 2018 template")).toBeVisible();
  });
});
