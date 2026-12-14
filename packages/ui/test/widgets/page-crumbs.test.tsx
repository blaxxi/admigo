import { describe, expect, it } from "vitest";
import { usePageCrumbs, usePageTitle, useRouteParams } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const NOTE_PAGE = "/customers/$customer/notes/$note";

function NotePage() {
  const { customer: owner = "", note = "" } = useRouteParams();
  usePageCrumbs([
    { resource: "customers" },
    { resource: "customers", id: owner },
    { label: `Note ${note}` },
  ]);
  return <p>Note body {note}</p>;
}

function crumbList(): HTMLOListElement {
  const list = document.querySelector<HTMLOListElement>('nav[aria-label="Breadcrumb"] ol');
  if (list === null) throw new Error("No breadcrumbs.");
  return list;
}

describe("nested custom pages", () => {
  it("should_route_params_inside_the_shell_with_parent_record_crumbs", async () => {
    const { screen } = await renderShell("/customers/4/notes/9", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        ...emptyLists(),
      ]),
      pages: [{ path: NOTE_PAGE, element: <NotePage /> }],
    });

    await expect.element(screen.getByText("Note body 9")).toBeVisible();
    expect(document.querySelector('nav[aria-label="Main"]')).not.toBeNull();
    await expect.poll(() => crumbList().textContent).toContain("Ada Park");
    const links = [...crumbList().querySelectorAll("a")].map((link) => [
      link.textContent,
      link.getAttribute("href"),
    ]);
    expect(links).toContainEqual(["Customers", "/customers"]);
    expect(links).toContainEqual(["Ada Park", "/customers/4"]);
    const current = crumbList().querySelector('[aria-current="page"]');
    expect(current?.textContent).toBe("Note 9");
    await expect.poll(() => document.title).toContain("Note 9");
  });

  it("should_fall_back_to_the_page_label_without_page_crumbs", async () => {
    const { screen } = await renderShell("/reports/7", {
      pages: [{ path: "/reports/$report", element: <p>Report body</p>, label: "Report" }],
    });

    await expect.element(screen.getByText("Report body")).toBeVisible();
    await expect
      .poll(() => crumbList().querySelector('[aria-current="page"]')?.textContent)
      .toBe("Report");
  });
});

describe("root crumb", () => {
  it("should_start_the_trail_at_the_resource_when_the_root_crumb_is_off", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        ...emptyLists(),
      ]),
      title: { rootCrumb: false },
    });

    await expect.element(screen.getByRole("heading", { name: "Ada Park" })).toBeVisible();
    await expect.poll(() => crumbList().textContent).toContain("Ada Park");
    expect(crumbList().textContent).not.toContain("Lumen Store");
    expect(crumbList().querySelector("li")?.textContent).toBe("Customers");
    await expect.poll(() => document.title).toContain("Lumen Store");
  });
});

describe("crumb count", () => {
  it("should_drop_the_count_from_the_last_crumb_when_crumb_counts_are_off", async () => {
    const { screen } = await renderShell("/customers", {
      admin: createTestAdmin([
        lumen.list("customers", [customer(4, { name: "Ada Park" })]),
        ...emptyLists(),
      ]),
      title: { rootCrumb: false, crumbCount: false },
    });

    await expect.element(screen.getByText("Ada Park")).toBeVisible();
    await expect
      .poll(() => crumbList().querySelector('[aria-current="page"]')?.textContent)
      .toBe("Customers");
    await settled();
    expect(document.querySelector('[data-slot="crumb-count"]')).toBeNull();
    expect(crumbList().querySelectorAll("li")).toHaveLength(1);
  });
});

function ReviewPage() {
  usePageCrumbs([{ resource: "customers" }, { label: "Review" }]);
  usePageTitle("Review customer notes");
  return <p>Review body</p>;
}

describe("page titles", () => {
  it("should_name_the_browser_tab_with_the_title_a_custom_page_sets", async () => {
    const { screen } = await renderShell("/reviews/3", {
      pages: [{ path: "/reviews/$review", element: <ReviewPage /> }],
    });

    await expect.element(screen.getByText("Review body")).toBeVisible();
    await expect.poll(() => document.title).toBe("Review customer notes · Lumen Store");
    expect(crumbList().querySelector('[aria-current="page"]')?.textContent).toBe("Review");
  });

  it("should_title_and_crumb_a_record_page_from_its_record_settings", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        ...emptyLists(),
      ]),
      records: {
        customers: {
          documentTitle: (record) => `Customer ${String(record["name"])}`,
          crumbs: () => [{ label: "People" }, { resource: "customers" }, { label: "Customer" }],
        },
      },
    });

    await expect.element(screen.getByRole("heading", { name: "Ada Park" })).toBeVisible();
    await expect.poll(() => document.title).toBe("Customer Ada Park · Lumen Store");
    await expect
      .poll(() => crumbList().querySelector('[aria-current="page"]')?.textContent)
      .toBe("Customer");
    expect(crumbList().textContent).toContain("People");
    expect(crumbList().textContent).toContain("Customers");
  });
});

describe("record titles", () => {
  it("should_title_and_crumb_the_record_page_from_its_title_template", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: createTestAdmin([
        lumen.record("orders", () => order(22, { customer: customer(1, { name: "Ada Park" }) })),
        lumen.list("orders", [order(22)]),
        ...emptyLists(),
      ]),
      records: { orders: { title: "{customer.name} · {status|label}" } },
    });

    await expect.element(screen.getByRole("heading", { name: "Ada Park · Paid" })).toBeVisible();
    await expect
      .poll(() => crumbList().querySelector('[aria-current="page"]')?.textContent)
      .toBe("Ada Park · Paid");
  });
});
