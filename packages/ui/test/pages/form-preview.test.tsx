import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

describe("form preview", () => {
  it("should_preview_the_unsaved_values_beside_the_form", async () => {
    const admin = createTestAdmin([
      lumen.record("products", () => product(4, { name: { en: "Brass lamp" } })),
      ...emptyLists(),
    ]);

    const { screen } = await renderShell("/products/4/edit", {
      admin,
      forms: {
        products: {
          preview: {
            title: "Shop card",
            render: (values) => <p data-testid="card">{JSON.stringify(values["price"])}</p>,
          },
        },
      },
    });

    await expect.element(screen.getByRole("heading", { name: "Shop card" })).toBeVisible();
    await expect.element(screen.getByTestId("card")).toBeVisible();
  });
});

describe("form aside", () => {
  it("should_place_the_aside_beside_the_form_on_wide_screens_with_the_record_and_values", async () => {
    const admin = createTestAdmin([
      lumen.record("products", () => product(4, { name: { en: "Brass lamp" }, price: 120 })),
      ...emptyLists(),
    ]);

    const { screen } = await renderShell("/products/4/edit", {
      admin,
      forms: {
        products: {
          aside: ({ values, record }) => (
            <p data-testid="context">{`${String(record?.["id"])}:${String(values["price"])}`}</p>
          ),
        },
      },
    });

    await expect.element(screen.getByTestId("context")).toHaveTextContent("4:120");
    await screen.getByRole("textbox", { name: "Price" }).fill("130");
    await expect.element(screen.getByTestId("context")).toHaveTextContent("4:130");
    const aside = document.querySelector<HTMLElement>('[data-slot="form-aside"]');
    const panel = document.querySelector<HTMLElement>('[data-slot="form-scroll"] [data-panel]');
    expect(aside?.getBoundingClientRect().left).toBeGreaterThan(
      panel?.getBoundingClientRect().left ?? Number.POSITIVE_INFINITY,
    );
    expect(aside?.getBoundingClientRect().top).toBe(panel?.getBoundingClientRect().top);
  });
});

describe("autosaved forms", () => {
  it("should_save_a_changed_field_when_it_loses_focus", async () => {
    const sent: unknown[] = [];
    const lamp = product(4, { name: { en: "Brass lamp" }, price: 120 });
    const admin = createTestAdmin([
      lumen.record("products", () => lamp),
      http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ data: lamp });
      }),
      ...emptyLists(),
    ]);

    const { screen } = await renderShell("/products/4/edit", {
      admin,
      forms: { products: { autosave: true } },
    });
    await screen.getByRole("textbox", { name: "Price" }).fill("130");
    await userEvent.tab();

    await expect.poll(() => sent).toEqual([{ price: 130 }]);
  });
});
