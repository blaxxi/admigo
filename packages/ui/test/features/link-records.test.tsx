import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { axeViolations } from "../axe";
import { product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const PRODUCT_ID = 7;
const NEW_ARRIVAL = { id: 1, name: "New arrival" };
const SUSTAINABLE = { id: 2, name: "Sustainable" };
const HANDCRAFTED = { id: 3, name: "Handcrafted" };
const TAGS = [
  { ...NEW_ARRIVAL, color: "blue" },
  { ...SUSTAINABLE, color: "green" },
  { ...HANDCRAFTED, color: "amber" },
];

interface Links {
  tags: { readonly id: number; readonly name: string }[];
  readonly attached: unknown[];
  readonly detached: string[];
}

function links(): Links {
  return { tags: [NEW_ARRIVAL, SUSTAINABLE], attached: [], detached: [] };
}

function handlers(state: Links) {
  const base = `${LUMEN_BASE_URL}/products/:id/tags`;
  return [
    lumen.record("products", () => product(PRODUCT_ID, { tags: state.tags })),
    lumen.list("products", [product(PRODUCT_ID, { tags: state.tags })]),
    lumen.list("tags", TAGS),
    lumen.list("categories", []),
    http.post(base, async ({ request }) => {
      const body = await request.json();
      state.attached.push(body);
      state.tags = [...state.tags, HANDCRAFTED];
      return HttpResponse.json({ data: state.tags });
    }),
    http.delete(`${base}/:tag`, ({ params }) => {
      state.detached.push(String(params["tag"]));
      state.tags = state.tags.filter((tag) => String(tag.id) !== params["tag"]);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

afterEach(clearToasts);

describe("linked records", () => {
  it("should_show_tags_as_neutral_chips_with_hue_dots_in_the_list", async () => {
    const state = links();
    const { screen } = await renderShell("/products", { handlers: handlers(state) });

    const row = screen.getByRole("row", { name: /Product 7/ });
    await expect.element(row.getByText("New arrival")).toBeVisible();
    const chip = row.getByText("Sustainable").element().closest('[data-slot="tag"]');
    expect(chip?.querySelector('[data-slot="hue-dot"]')).not.toBeNull();
  });

  it("should_keep_the_add_button_in_sentence_case_when_the_singular_is_capitalized", async () => {
    const state = links();
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, {
      handlers: handlers(state),
      i18n: { overrides: { en: { app: { resources: { tags: { label_one: "Tag" } } } } } },
    });

    await expect.element(screen.getByRole("button", { name: "Add tag" })).toBeVisible();
  });

  it("should_attach_a_tag_picked_from_the_tags_resource", async () => {
    const state = links();
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, { handlers: handlers(state) });

    await screen.getByRole("button", { name: "Add tag" }).click();
    await screen.getByRole("option", { name: /Handcrafted/ }).click();

    await expect.poll(() => state.attached).toEqual([{ ids: [HANDCRAFTED.id] }]);
    await expect
      .element(screen.getByRole("group", { name: "Tags" }).getByText("Handcrafted"))
      .toBeVisible();
  });

  it("should_detach_a_tag_from_its_chip", async () => {
    const state = links();
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, { handlers: handlers(state) });

    await screen.getByRole("button", { name: "Remove Sustainable" }).click();

    await expect.poll(() => state.detached).toEqual([String(SUSTAINABLE.id)]);
    await expect
      .element(screen.getByRole("group", { name: "Tags" }).getByText("Sustainable"))
      .not.toBeInTheDocument();
  });

  it("should_have_no_accessibility_violations_with_the_picker_open", async () => {
    const state = links();
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, { handlers: handlers(state) });

    await screen.getByRole("button", { name: "Add tag" }).click();
    await expect.element(screen.getByRole("option", { name: /Handcrafted/ })).toBeVisible();

    expect(await axeViolations()).toEqual([]);
  });
});
