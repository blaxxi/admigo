import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import {
  DirectoryView,
  GalleryView,
  LookupView,
  RecordLayout,
  useResourceView,
  useRouteParams,
} from "../src";
import { useState } from "react";
import { userEvent } from "vitest/browser";
import { createTestAdmin, customer, order, product } from "./factories";
import { lumen } from "./msw/lumen";
import { renderShell } from "./shell";
import "../src/app/styles/styles.css";

const PERSON = { resources: { customers: { fields: { email: { type: "email" as const } } } } };

function TeamPage(): ReactElement {
  return (
    <div className="flex flex-1 flex-col">
      <DirectoryView resource="customers" />
      <LookupView resource="tags" />
    </div>
  );
}

function CustomerCard(): ReactElement {
  return <RecordLayout resource="customers" id="4" />;
}

afterEach(() => cleanup());

describe("public building blocks", () => {
  it("should_render_views_composed_on_a_user_page", async () => {
    const { screen } = await renderShell("/team", {
      admin: createTestAdmin(
        [
          lumen.list("customers", [customer(1, { name: "Ada Park" })]),
          lumen.list("tags", [{ id: 1, name: "Bestseller", color: "amber" }]),
        ],
        PERSON,
      ),
      pages: [{ path: "/team", element: <TeamPage /> }],
    });

    await expect.element(screen.getByRole("region", { name: "Customers directory" })).toBeVisible();
    await expect.element(screen.getByText("Ada Park")).toBeVisible();
    await expect.element(screen.getByText("Bestseller")).toBeVisible();
  });

  it("should_render_a_record_layout_on_a_user_page", async () => {
    const { screen } = await renderShell("/customer-card", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", [order(1, { customer_id: 4 })]),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      pages: [{ path: "/customer-card", element: <CustomerCard /> }],
    });

    await expect.element(screen.getByRole("heading", { name: "Ada Park", level: 1 })).toBeVisible();
    expect(document.querySelector('[data-slot="record-profile"]')).not.toBeNull();
  });
});

const IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function catalog() {
  return createTestAdmin([
    lumen.list("products", [
      product(1, {
        name: { en: "Desk lamp" },
        price: 42,
        images: [{ id: 1, url: IMAGE, width: 1, height: 1 }],
      }),
      product(2, { name: { en: "Floor lamp" }, price: 90 }),
    ]),
    lumen.list("categories", []),
  ]);
}

function showOn(element: ReactElement) {
  return renderShell("/catalog", { admin: catalog(), pages: [{ path: "/catalog", element }] });
}

describe("gallery customization layers", () => {
  it("should_show_only_the_chosen_fields_when_fields_are_given", async () => {
    await showOn(<GalleryView resource="products" fields={["price"]} />);

    await expect.poll(() => document.querySelectorAll('[data-slot="field-chip"]').length).toBe(2);
    expect(document.querySelector('[data-slot="field-chip"]')?.textContent).toContain("Price");
  });

  it("should_render_a_custom_card_from_the_slot_with_record_and_actions", async () => {
    const { screen } = await showOn(
      <GalleryView
        resource="products"
        renderCard={(card) => (
          <button type="button" data-slot="my-card" onClick={card.open}>
            {String(card.record["price"])}
          </button>
        )}
      />,
    );

    await expect.element(screen.getByRole("button", { name: "42" })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="gallery-card"]')).toHaveLength(0);
  });

  it("should_take_a_class_name_and_an_empty_state", async () => {
    const { screen } = await renderShell("/catalog", {
      admin: createTestAdmin([lumen.list("products", []), lumen.list("categories", [])]),
      pages: [
        {
          path: "/catalog",
          element: (
            <GalleryView resource="products" className="my-gallery" empty={<p>No lamps yet</p>} />
          ),
        },
      ],
    });

    await expect.element(screen.getByText("No lamps yet")).toBeVisible();
    expect(document.querySelector('[data-slot="gallery-view"]')?.classList).toContain("my-gallery");
  });

  it("should_follow_a_controlled_selection", async () => {
    function Controlled(): ReactElement {
      const [selected, setSelected] = useState<readonly string[]>(["2"]);
      return (
        <>
          <output data-slot="picked">{selected.join(",")}</output>
          <GalleryView resource="products" selected={selected} onSelectedChange={setSelected} />
        </>
      );
    }
    const { screen } = await showOn(<Controlled />);
    await expect.element(screen.getByText("1 selected")).toBeVisible();

    await screen.getByRole("checkbox", { name: "Select Desk lamp" }).click();

    await expect
      .poll(() => document.querySelector('[data-slot="picked"]')?.textContent)
      .toBe("2,1");
  });

  it("should_drive_fully_custom_markup_from_the_headless_hook", async () => {
    function Headless(): ReactElement {
      const view = useResourceView({ resource: "products" });
      return (
        <ul aria-label="Custom products">
          {view.records.map((record) => (
            <li key={view.idOf(record)}>
              <button type="button" onClick={() => view.open(view.idOf(record))}>
                {view.idOf(record)}
              </button>
            </li>
          ))}
        </ul>
      );
    }
    const { screen, router } = await showOn(<Headless />);

    await userEvent.click(screen.getByRole("button", { name: "2" }));

    await expect.poll(() => router.state.location.pathname).toBe("/products/2");
  });
});

function ReportPage(): ReactElement {
  const { sku } = useRouteParams();
  return <p>Report for {sku}</p>;
}

describe("route params on user pages", () => {
  it("should_read_the_params_of_a_user_page_path", async () => {
    const { screen } = await renderShell("/reports/SHELF2633OAK04352", {
      admin: createTestAdmin([]),
      pages: [{ path: "/reports/$sku", element: <ReportPage /> }],
    });

    await expect.element(screen.getByText("Report for SHELF2633OAK04352")).toBeVisible();
  });
});
