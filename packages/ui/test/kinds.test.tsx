import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { AdmigoApp, defineKind, OperationForm } from "../src";
import type { KindFilterProps, KindInputProps, KindValueProps } from "../src";
import { act } from "./act";
import { createTestAdmin, lumenSpecWith, product } from "./factories";
import { lumen } from "./msw/lumen";
import { DESKTOP, emptyLists, renderShell } from "./shell";
import "../src/app/styles/styles.css";

const MAX_STARS = 5;
const STAR_LEVELS = [1, 2, 3, 4, 5] as const;
const NEEDS_RATING = "Rate the product";
const RATED = 4;
const RATING_FIELD = { type: "integer", nullable: true } as const;
const ACCENT = "#336699";
const SPEC = lumenSpecWith({
  ProductResource: { rating: RATING_FIELD, accent_color: { type: ["string", "null"] } },
  UpdateProductRequest: { rating: RATING_FIELD, accent_color: { type: ["string", "null"] } },
});
const FILTERABLE = {
  resources: {
    products: {
      fields: { rating: { format: "rating", filterOps: ["eq" as const, "gt" as const] } },
    },
  },
};

function starsText(value: number): string {
  return `${String(value)} of ${String(MAX_STARS)} stars`;
}

function Stars({ value, text }: Pick<KindValueProps<number>, "value" | "text">): ReactElement {
  return (
    <span data-slot="stars" role="img" aria-label={text}>
      {"★".repeat(value)}
      {"☆".repeat(MAX_STARS - value)}
    </span>
  );
}

function StarsDetail({ value, text }: KindValueProps<number>): ReactElement {
  return (
    <span data-slot="stars-detail">
      <Stars value={value} text={text} />
    </span>
  );
}

function StarPicker({
  value,
  label,
  pick,
}: {
  readonly value: number | null | undefined;
  readonly label: string;
  readonly pick: (value: number) => void;
}): ReactElement {
  return (
    <div role="radiogroup" aria-label={label}>
      {STAR_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          role="radio"
          aria-checked={value === level}
          aria-label={starsText(level)}
          onClick={() => pick(level)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function StarsInput({ value, label, onChange }: KindInputProps<number>): ReactElement {
  return <StarPicker value={value} label={label} pick={onChange} />;
}

function StarsFilter({ value, onCommit }: KindFilterProps<number>): ReactElement {
  return <StarPicker value={value} label="Stars" pick={onCommit} />;
}

const rating = defineKind({
  name: "rating",
  match: (field) => field.format === "rating",
  parse: (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_STARS
      ? value
      : undefined,
  text: starsText,
  cell: Stars,
  value: StarsDetail,
  input: StarsInput,
  validate: (value) => (value === null ? NEEDS_RATING : undefined),
  filter: { operators: ["gt", "eq"], input: StarsFilter },
});

function catalog(rated: number | null = RATED) {
  const lamp = product(1, { name: { en: "Desk lamp" }, rating: rated, accent_color: ACCENT });
  return createTestAdmin(
    [
      lumen.list("products", [lamp]),
      lumen.record("products", () => lamp),
      lumen.list("categories", []),
      lumen.list("tags", []),
    ],
    FILTERABLE,
    {},
    SPEC,
  );
}

const COUNTRY_FIELD = { type: ["string", "null"] } as const;
const COUNTRY_SPEC = lumenSpecWith({
  ProductResource: { origin_country: COUNTRY_FIELD },
  UpdateProductRequest: { origin_country: COUNTRY_FIELD },
});

const UPDATE_COUNTRY_SPEC = structuredClone(COUNTRY_SPEC);
Reflect.set(
  UPDATE_COUNTRY_SPEC.paths["/products/{product}"].put.requestBody.content["application/json"]
    .schema.properties,
  "origin_country",
  COUNTRY_FIELD,
);

function madeIn(spec = COUNTRY_SPEC) {
  const lamp = product(1, { name: { en: "Desk lamp" }, origin_country: "DE" });
  return createTestAdmin(
    [lumen.record("products", () => lamp), lumen.list("categories", []), lumen.list("tags", [])],
    {},
    {},
    spec,
  );
}

function starCells(): readonly Element[] {
  return [...document.querySelectorAll('[data-slot="stars"]')];
}

afterEach(async () => {
  vi.useRealTimers();
  await cleanup();
  localStorage.clear();
});

describe("custom field kinds", () => {
  it("should_render_a_registered_kind_in_table_cells_when_passed_to_the_app", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    window.history.replaceState(null, "", "/products");

    const screen = await render(
      <AdmigoApp admin={catalog()} kinds={[rating]} display={{ views: { products: "table" } }} />,
    );

    await expect.poll(() => starCells().length).toBe(1);
    expect(starCells()[0]?.textContent).toBe("★★★★☆");
    await expect.element(screen.getByRole("img", { name: starsText(RATED) })).toBeVisible();
    window.history.replaceState(null, "", "/");
  });

  it("should_render_the_value_part_in_record_facts", async () => {
    await renderShell("/products/1", { admin: catalog(), kinds: [rating] });

    await expect.poll(() => document.querySelector('[data-slot="stars-detail"]')).not.toBeNull();
  });

  it("should_edit_with_the_kind_input_and_check_it_with_the_kind_rule", async () => {
    const { screen } = await renderShell("/products/1/edit", {
      admin: catalog(null),
      kinds: [rating],
    });
    const group = screen.getByRole("radiogroup", { name: "Rating" });
    await expect.element(group).toBeVisible();

    await screen.getByRole("textbox", { name: "Price" }).fill("12");
    await screen.getByRole("button", { name: /Save changes/ }).click();
    await expect.element(screen.getByText(NEEDS_RATING)).toBeVisible();

    await group.getByRole("radio", { name: starsText(3) }).click();
    await expect.element(group.getByRole("radio", { name: starsText(3) })).toBeChecked();
    await expect.element(screen.getByText(NEEDS_RATING)).not.toBeInTheDocument();
  });

  it("should_name_a_filter_value_with_the_kind_text_and_edit_it_with_the_kind_input", async () => {
    const { screen, router } = await renderShell("/products?f.rating.eq=3", {
      admin: catalog(),
      kinds: [rating],
    });
    const chip = screen.getByRole("button", { name: new RegExp(starsText(3)) });
    await expect.element(chip).toBeVisible();

    await chip.click();
    await screen.getByRole("radio", { name: starsText(4) }).click();

    await expect.poll(() => router.state.location.href).toContain("f.rating.eq=4");
  });

  it("should_show_the_kind_text_as_the_command_palette_subtitle", async () => {
    const searched = {
      ...FILTERABLE,
      resources: {
        products: {
          ...FILTERABLE.resources.products,
          globalSearch: { title: "name", subtitle: "rating" },
        },
      },
    };
    const lamp = product(1, { name: { en: "Halo desk lamp" }, rating: RATED });
    const admin = createTestAdmin(
      [lumen.list("products", [lamp]), lumen.record("products", () => lamp), ...emptyLists()],
      searched,
      {},
      SPEC,
    );
    const { screen } = await renderShell("/orders", { admin, kinds: [rating] });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
    await expect.element(screen.getByRole("combobox", { name: "Search" })).toHaveFocus();
    await act(() => userEvent.keyboard("ha"));

    await expect
      .element(screen.getByRole("option", { name: /Halo desk lamp/ }).getByText(starsText(RATED)))
      .toBeVisible();
  });

  it("should_keep_the_page_and_show_the_text_when_a_kind_cell_throws", async () => {
    const broken = defineKind({
      name: "rating",
      match: (field) => field.format === "rating",
      parse: (value) => (typeof value === "number" ? value : undefined),
      text: starsText,
      cell: () => {
        throw new Error("Broken stars");
      },
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { screen } = await renderShell("/products", { admin: catalog(), kinds: [broken] });

    await expect.element(screen.getByText("Desk lamp")).toBeVisible();
    await expect.element(screen.getByText(starsText(RATED))).toBeVisible();
    quiet.mockRestore();
  });

  it("should_use_the_kind_named_in_the_display_config_without_a_matcher", async () => {
    const plain = defineKind({
      name: "stars",
      parse: (value) => (typeof value === "number" ? value : undefined),
      text: starsText,
      cell: Stars,
    });

    await renderShell("/products", {
      admin: catalog(),
      kinds: [plain],
      fields: { products: { rating: { kind: "stars" } } },
    });

    await expect.poll(() => starCells().length).toBe(1);
  });

  it("should_fall_back_to_the_plain_value_when_the_named_kind_is_unknown", async () => {
    const { screen } = await renderShell("/products", {
      admin: catalog(),
      kinds: [rating],
      fields: { products: { rating: { kind: "missing" } } },
    });

    await expect.element(screen.getByText("Desk lamp")).toBeVisible();
    expect(starCells()).toHaveLength(0);
    expect(document.querySelector('[data-slot="kind-cell"]')).toBeNull();
  });

  it("should_keep_a_plain_input_when_the_display_config_turns_the_kind_off", async () => {
    const { screen } = await renderShell("/products/1/edit", {
      admin: madeIn(),
      fields: { products: { origin_country: { kind: false } } },
    });

    await expect.element(screen.getByRole("textbox", { name: "Origin country" })).toHaveValue("DE");
    expect(document.querySelector('[data-slot="country-flag"]')).toBeNull();
  });

  it("should_keep_a_plain_input_in_an_operation_form_of_the_resource_with_the_kind_off", async () => {
    const { screen } = await renderShell("/details", {
      admin: madeIn(UPDATE_COUNTRY_SPEC),
      fields: { products: { origin_country: { kind: false } } },
      pages: [
        {
          path: "/details",
          element: (
            <OperationForm
              operation="products.update"
              input={{ path: { product: 1 } }}
              values={{ origin_country: "DE" }}
              only={["origin_country"]}
            />
          ),
        },
      ],
    });

    await expect.element(screen.getByRole("textbox", { name: "Origin country" })).toHaveValue("DE");
    expect(document.querySelector('[data-slot="country-flag"]')).toBeNull();
  });

  it("should_replace_a_built_in_kind_part_when_a_kind_reuses_its_name", async () => {
    const color = defineKind({
      name: "color",
      parse: (value) => (typeof value === "string" ? value : undefined),
      text: (value) => value,
      input: ({ id, value, onChange }) => (
        <input
          id={id}
          data-slot="my-color"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
        />
      ),
    });

    const { screen } = await renderShell("/products/1/edit", { admin: catalog(), kinds: [color] });

    await expect.element(screen.getByRole("textbox", { name: "Accent color" })).toHaveValue(ACCENT);
    expect(document.querySelector('[data-slot="my-color"]')).not.toBeNull();
  });
});
