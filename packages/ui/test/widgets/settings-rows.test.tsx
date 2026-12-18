import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { SettingsView } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin } from "../factories";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRICE = {
  type: "object",
  required: ["id", "brand", "feature", "price", "currency", "code", "enabled"],
  properties: {
    id: { type: "integer" },
    brand: { type: "string", enum: ["north", "south"] },
    feature: { type: "string" },
    price: { type: "integer" },
    currency: { type: "string", enum: ["eur", "usd", "pln"], minLength: 3, maxLength: 3 },
    code: { type: "string", maxLength: 10 },
    enabled: { type: "boolean" },
  },
};
const WRITE = {
  type: "object",
  properties: {
    price: { type: "integer" },
    currency: { type: "string", enum: ["eur", "usd", "pln"], minLength: 3, maxLength: 3 },
    code: { type: "string", maxLength: 10 },
    enabled: { type: "boolean" },
  },
};
const ok = (schema: unknown) => ({
  "200": { description: "OK", content: { "application/json": { schema } } },
});

function pricesSpec(): typeof lumenStoreSpec {
  const spec = structuredClone(lumenStoreSpec);
  Object.assign(spec.paths, {
    "/prices": {
      get: {
        operationId: "prices.index",
        parameters: [
          { name: "brand", in: "query", schema: { type: "string", enum: ["north", "south"] } },
        ],
        responses: ok({ type: "object", properties: { data: { type: "array", items: PRICE } } }),
      },
    },
    "/prices/{price}": {
      parameters: [{ name: "price", in: "path", required: true, schema: { type: "integer" } }],
      get: { operationId: "prices.show", responses: ok(PRICE) },
      patch: {
        operationId: "prices.update",
        requestBody: { content: { "application/json": { schema: WRITE } } },
        responses: ok(PRICE),
      },
    },
  });
  return spec;
}

const ROWS = [
  {
    id: 1,
    brand: "north",
    feature: "Express",
    price: 3599,
    currency: "eur",
    code: "EX",
    enabled: true,
  },
  {
    id: 2,
    brand: "north",
    feature: "Report",
    price: 899,
    currency: "eur",
    code: "RP",
    enabled: false,
  },
  {
    id: 3,
    brand: "north",
    feature: "Label",
    price: 699,
    currency: "usd",
    code: "SAMPLER12",
    enabled: true,
  },
];
const FIELDS = ["price", "currency", "code", "enabled"] as const;
const LABELS = ["Price", "Currency", "Code", "Enabled"] as const;
const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const TOLERANCE = 1.5;

function handlers() {
  return [
    http.get(`${LUMEN_BASE_URL}/prices`, () => HttpResponse.json({ data: ROWS })),
    http.patch(`${LUMEN_BASE_URL}/prices/:id`, async ({ params, request }) =>
      HttpResponse.json({ ...ROWS[Number(params.id) - 1], ...((await request.json()) as object) }),
    ),
  ];
}

function onPage(
  viewport: { readonly width: number; readonly height: number },
  fields: readonly string[] = FIELDS,
) {
  return renderShell("/prices", {
    admin: createTestAdmin(
      [...handlers(), ...emptyLists()],
      { resources: { prices: { titleField: "feature" } } },
      {},
      pricesSpec(),
    ),
    pages: [
      {
        path: "/prices",
        element: (
          <SettingsView
            resource="prices"
            scope={{ field: "brand", default: "north" }}
            fields={[...fields]}
          />
        ),
      },
    ],
    viewport,
  });
}

function isolateStorage(): void {
  const own = new Map<string, string>();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => own.get(key) ?? null);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
    own.set(key, value);
  });
}

beforeEach(isolateStorage);
afterEach(() => vi.restoreAllMocks());

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="settings-row"]')];
}

function controls(row: Element): HTMLElement[] {
  return [
    ...row.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not([aria-hidden="true"]), [role="combobox"], [role="switch"], button',
    ),
  ].filter((element) => element.getBoundingClientRect().height > 0);
}

function visible(element: Element): boolean {
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();
  return style.visibility !== "hidden" && box.width > 1 && box.height > 1;
}

function visibleText(row: Element, text: string): boolean {
  return [...row.querySelectorAll("label, span, p")].some(
    (element) => element.textContent?.trim() === text && visible(element),
  );
}

function center(element: Element): number {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
}

describe("SettingsView rows", () => {
  it("should_fill_the_content_width_with_the_actions_pinned_to_the_right", async () => {
    const { screen } = await onPage(DESKTOP);
    await expect.element(screen.getByRole("form", { name: "Label" })).toBeVisible();

    const list = document.querySelector('[data-slot="settings-rows"]');
    const area = list?.getBoundingClientRect();
    expect(area).toBeDefined();
    for (const row of rows()) {
      const box = row.getBoundingClientRect();
      const save = row.querySelector<HTMLElement>('button[type="submit"]');
      expect(area!.right - box.right).toBeLessThanOrEqual(24);
      expect(box.right - save!.getBoundingClientRect().right).toBeLessThanOrEqual(16);
    }
  });

  it("should_center_every_control_of_a_row_on_one_line", async () => {
    const { screen } = await onPage(DESKTOP);
    await expect.element(screen.getByRole("form", { name: "Report" })).toBeVisible();

    for (const row of rows()) {
      const centers = controls(row).map(center);
      expect(centers.length).toBeGreaterThanOrEqual(FIELDS.length);
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(TOLERANCE);
    }
  });

  it("should_label_the_columns_once_in_a_header_aligned_to_the_controls", async () => {
    const { screen } = await onPage(DESKTOP);
    const report = screen.getByRole("form", { name: "Report" });
    await expect.element(report).toBeVisible();

    const headers = document.querySelectorAll('[data-slot="settings-header"]');
    expect(headers).toHaveLength(1);
    const header = headers[0]!;
    for (const row of rows()) {
      for (const label of LABELS) expect(visibleText(row, label)).toBe(false);
    }
    const second = rows()[1]!;
    for (const [index, name] of FIELDS.entries()) {
      const cell = header.querySelector(`[data-field="${name}"]`);
      expect(cell?.textContent).toContain(LABELS[index]);
      const field = second.querySelector(`[data-field="${name}"]`);
      expect(
        Math.abs(cell!.getBoundingClientRect().left - field!.getBoundingClientRect().left),
      ).toBeLessThanOrEqual(TOLERANCE);
    }
    await expect.element(report.getByRole("switch", { name: "Enabled" })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_offer_a_fixed_set_of_values_as_a_select", async () => {
    const { screen } = await onPage(DESKTOP);
    const report = screen.getByRole("form", { name: "Report" });
    await expect.element(report).toBeVisible();

    const currency = report.getByRole("combobox", { name: "Currency" });
    await expect.element(currency).toBeVisible();
    const price = report.getByRole("textbox", { name: "Price" }).element().closest("[data-field]");
    expect(currency.element().getBoundingClientRect().width).toBeLessThanOrEqual(
      price!.getBoundingClientRect().width + TOLERANCE,
    );
    for (const row of rows()) expect(visibleText(row, "3/3")).toBe(false);
  });

  it("should_show_the_character_count_only_on_focus_or_near_the_limit", async () => {
    const { screen } = await onPage(DESKTOP);
    const express = screen.getByRole("form", { name: "Express" });
    await expect.element(express).toBeVisible();

    expect(visibleText(rows()[0]!, "2/10")).toBe(false);
    expect(visibleText(rows()[2]!, "9/10")).toBe(true);
    await express.getByRole("textbox", { name: "Code" }).click();
    await expect.poll(() => visibleText(rows()[0]!, "2/10")).toBe(true);
  });

  it("should_stack_each_row_with_its_own_labels_on_a_phone", async () => {
    const { screen } = await onPage(PHONE);
    await expect.element(screen.getByRole("form", { name: "Label" })).toBeVisible();

    expect(document.querySelector('[data-slot="settings-header"]')).toBeNull();
    for (const row of rows()) {
      for (const label of LABELS) expect(visibleText(row, label)).toBe(true);
      expect(visibleText(row, "Optional")).toBe(false);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });

  it("should_start_each_phone_row_at_the_card_padding_when_controls_are_touch_sized", async () => {
    document.documentElement.style.setProperty("--control-h", TOUCH_CONTROL_H);
    onTestFinished(() => {
      document.documentElement.style.removeProperty("--control-h");
    });
    const { screen } = await onPage(PHONE, ["price"]);
    await expect.element(screen.getByRole("form", { name: "Label" })).toBeVisible();

    for (const row of rows()) expect(firstTextInset(row)).toBeLessThanOrEqual(CARD_PADDING_MAX);
  });
});

const CARD_PADDING_MAX = 16;
const TOUCH_CONTROL_H = "40px";

function firstTextInset(card: Element): number {
  const heading = card.querySelector("h3");
  const range = document.createRange();
  range.selectNodeContents(heading ?? card);
  const [line] = [...range.getClientRects()].filter((rect) => rect.height > 0);
  return (line?.top ?? Number.POSITIVE_INFINITY) - card.getBoundingClientRect().top - 1;
}
