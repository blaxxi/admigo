import type { Admin } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import lumenStoreSpec from "../../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { createTestAdmin, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const CONTENT_LOCALE_KEY = "admigo_content_locale";
const SOURCE_TEXT = "Solid oak top";
const GERMAN_TEXT = "Massive Eichenplatte";
const SOURCE_NAME = "Oak desk";
const GERMAN_NAME = "Eichenschreibtisch";

function description(admin: Admin, value: unknown) {
  const def = admin.resource("products").def;
  const field = def.fields.find((candidate) => candidate.name === "description");
  if (field === undefined) throw new Error("products has no description field");
  return <Cell def={def} field={field} record={product(1, { description: value })} />;
}

afterEach(() => localStorage.removeItem(CONTENT_LOCALE_KEY));

function withoutLocales(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutLocales);
  if (typeof node !== "object" || node === null) return node;
  if (Reflect.get(node, "x-translatable") === true) {
    return { type: "object", "x-translatable": true, additionalProperties: { type: "string" } };
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, withoutLocales(value)]),
  );
}

function unlocalizedSpec(): typeof lumenStoreSpec {
  const spec = withoutLocales(structuredClone(lumenStoreSpec));
  if (typeof spec !== "object" || spec === null) throw new Error("Spec is not an object.");
  return Object.assign(structuredClone(lumenStoreSpec), spec);
}

describe("translated cells", () => {
  it("should_show_the_chosen_content_locale_when_it_is_translated", async () => {
    localStorage.setItem(CONTENT_LOCALE_KEY, "de");
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      description(admin, { en: SOURCE_TEXT, de: GERMAN_TEXT }),
      { admin },
    );

    await expect.element(screen.getByText(GERMAN_TEXT)).toBeVisible();
    expect(document.querySelector('[data-slot="translation-fallback"]')).toBeNull();
  });

  it("should_fall_back_to_the_source_in_muted_italics_with_a_spoken_note", async () => {
    localStorage.setItem(CONTENT_LOCALE_KEY, "de");
    const admin = createTestAdmin();

    const screen = await renderWithProviders(description(admin, { en: SOURCE_TEXT }), { admin });

    await expect.element(screen.getByText(SOURCE_TEXT)).toBeVisible();
    const fallback = document.querySelector<HTMLElement>('[data-slot="translation-fallback"]');
    expect(getComputedStyle(fallback ?? document.body).fontStyle).toBe("italic");
    expect(fallback?.textContent).toContain("Not translated to German. Showing English.");
    await expect.element(screen.getByText("EN", { exact: true })).toBeVisible();
  });
});

describe("translatable fields without declared locales", () => {
  it("should_show_the_record_page_when_no_field_lists_its_locales", async () => {
    const desk = product(1, { name: { en: SOURCE_NAME }, description: { en: SOURCE_TEXT } });
    const admin = createTestAdmin(
      [
        lumen.list("products", [desk]),
        lumen.record("products", () => desk),
        lumen.list("categories", []),
        lumen.list("tags", []),
      ],
      {},
      {},
      unlocalizedSpec(),
    );

    const { screen } = await renderShell("/products/1", { admin });

    await expect.element(screen.getByRole("heading", { name: SOURCE_NAME })).toBeVisible();
    await expect.element(screen.getByText(SOURCE_TEXT).first()).toBeVisible();
  });
});

describe("content language menu", () => {
  it("should_switch_every_translated_title_in_the_list_from_the_header", async () => {
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1, { name: { en: SOURCE_NAME, de: GERMAN_NAME } })]),
      ],
    });
    await expect.element(screen.getByText(SOURCE_NAME)).toBeVisible();

    await screen.getByRole("button", { name: /content language: English/ }).click();
    await screen.getByRole("menuitemradio", { name: /German/ }).click();

    await expect.element(screen.getByText(GERMAN_NAME)).toBeVisible();
    expect(localStorage.getItem(CONTENT_LOCALE_KEY)).toBe("de");
  });
});
