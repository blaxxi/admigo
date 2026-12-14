import { spokenText } from "../spoken";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TRANSLATED = product(1, { name: { en: "Halo desk lamp", de: "Halo Tischleuchte" } });
const UNTRANSLATED = product(2, { name: { en: "Arc floor lamp" } });
const COMPLETE = product(3, {
  name: { en: "Drum shade", de: "Trommelschirm", ru: "Абажур барабан" },
});
const GERMAN = "Bogenstehleuchte";

interface Catalogue {
  readonly rows: LumenRecord[];
  readonly urls: string[];
  readonly sent: unknown[];
}

function catalogue(): Catalogue {
  return { rows: [TRANSLATED, UNTRANSLATED, COMPLETE], urls: [], sent: [] };
}

function handlers(state: Catalogue) {
  return [
    http.get(`${LUMEN_BASE_URL}/products`, ({ request }) => {
      state.urls.push(request.url);
      return HttpResponse.json({ data: state.rows, meta: { total: state.rows.length } });
    }),
    http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request, params }) => {
      const body = await request.json();
      state.sent.push(body);
      const index = state.rows.findIndex((row) => String(row["id"]) === params["id"]);
      const saved = { ...state.rows[index], ...(typeof body === "object" ? body : {}) };
      state.rows[index] = saved;
      return HttpResponse.json({ data: saved });
    }),
    lumen.list("categories", []),
  ];
}

function names(): string[] {
  return [...document.querySelectorAll('tbody tr td[data-col="name"]')].map((cell) =>
    spokenText(cell),
  );
}

afterEach(async () => {
  await cleanup();
  localStorage.clear();
});

describe("translations in the list", () => {
  it("should_offer_a_missing_language_view_that_checks_the_loaded_page", async () => {
    const state = catalogue();
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin(handlers(state)),
    });
    await expect.element(screen.getByText("Drum shade")).toBeVisible();

    await screen.getByRole("link", { name: "Missing German" }).click();

    await expect.poll(names).toEqual(["Arc floor lamp"]);
    await expect.element(screen.getByText("Only this page is checked")).toBeVisible();
    expect(state.urls.every((url) => !decodeURIComponent(url).includes("name.de"))).toBe(true);
    await expect.element(screen.getByRole("columnheader", { name: /Name · DE/ })).toBeVisible();
  });

  it("should_show_a_column_per_language_in_the_translations_display", async () => {
    const state = catalogue();
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin(handlers(state)),
    });
    await expect.element(screen.getByText("Drum shade")).toBeVisible();

    await screen.getByRole("button", { name: "Display" }).click();
    await screen.getByRole("menuitemradio", { name: "Name" }).click();
    await userEvent.keyboard("{Escape}");

    for (const code of ["EN", "DE", "RU"]) {
      await expect
        .element(screen.getByRole("columnheader", { name: new RegExp(`Name · ${code}`) }))
        .toBeVisible();
    }
    const missing = document.querySelector('tr[data-row-id="2"] td[data-col="name.de"]');
    expect(missing?.querySelector('[data-slot="missing-translation"]')).not.toBeNull();
  });

  it("should_save_one_language_from_its_cell", async () => {
    const state = catalogue();
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin(handlers(state)),
    });
    await expect.element(screen.getByText("Drum shade")).toBeVisible();
    await screen.getByRole("button", { name: "Display" }).click();
    await screen.getByRole("menuitemradio", { name: "Name" }).click();
    await userEvent.keyboard("{Escape}");

    const cell = document.querySelector<HTMLElement>('tr[data-row-id="2"] td[data-col="name.de"]');
    if (cell === null) throw new Error("No German cell.");
    await userEvent.dblClick(cell);
    await screen.getByRole("textbox", { name: /Name/ }).fill(GERMAN);
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => state.sent).toEqual([{ name: { en: "Arc floor lamp", de: GERMAN } }]);
  });

  it("should_show_which_language_a_list_search_matched", async () => {
    const state = catalogue();
    const { screen } = await renderShell("/products?q=trommel", {
      admin: createTestAdmin(handlers(state)),
    });

    const row = screen.getByRole("row", { name: /Drum shade/ });
    await expect.element(row.getByText("DE", { exact: true })).toBeVisible();
    const match = row.element().querySelector('[data-slot="matched-locale"]');
    expect(match?.getAttribute("title")).toBe("Trommelschirm");
    expect(match?.textContent).toContain("Matched in German:");
  });

  it("should_have_no_accessibility_violations_in_the_translations_display", async () => {
    const state = catalogue();
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin(handlers(state)),
    });
    await expect.element(screen.getByText("Drum shade")).toBeVisible();
    await screen.getByRole("link", { name: "Missing German" }).click();
    await expect.poll(names).toEqual(["Arc floor lamp"]);

    expect(await axeViolations()).toEqual([]);
  });
});
