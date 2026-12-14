import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordOptions } from "../../../src/entities/resource";
import { axeViolations } from "../../axe";
import { createTestAdmin } from "../../factories";
import { LUMEN_BASE_URL, lumen } from "../../msw/lumen";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

function admin() {
  return createTestAdmin([lumen.list("tags", []), lumen.list("orders", [])]);
}

describe("record options", () => {
  it("should_say_nothing_matches_outside_an_empty_listbox", async () => {
    const tags = admin();
    const { screen } = await renderShell("/pick", {
      admin: tags,
      pages: [
        {
          path: "/pick",
          element: (
            <RecordOptions
              target={tags.resource("tags")}
              selected={[]}
              label="Tags"
              onPick={() => undefined}
            />
          ),
        },
      ],
    });

    await expect.element(screen.getByText("No matches")).toBeVisible();
    expect(screen.getByRole("listbox", { name: "Tags" }).elements()).toEqual([]);
    expect(await axeViolations()).toEqual([]);
  });

  it("should_tell_two_options_with_the_same_name_apart", async () => {
    const orders = createTestAdmin([
      lumen.list("customers", [
        { id: 1, name: "Ada Park", email: "ada@one.test", created_at: "2026-10-01T09:00:00Z" },
        { id: 2, name: "Ada Park", email: "ada@two.test", created_at: "2026-11-02T09:00:00Z" },
        { id: 3, name: "Bo Lin", email: "bo@lin.test", created_at: "2026-11-03T09:00:00Z" },
      ]),
    ]);
    const { screen } = await renderShell("/pick", {
      admin: orders,
      pages: [
        {
          path: "/pick",
          element: (
            <RecordOptions
              target={orders.resource("customers")}
              selected={[]}
              label="Customers"
              onPick={() => undefined}
            />
          ),
        },
      ],
    });
    await expect.element(screen.getByText("Bo Lin")).toBeVisible();

    const hints = [...document.querySelectorAll('[data-slot="option-hint"]')].map(
      (hint) => hint.textContent,
    );
    expect(hints).toHaveLength(2);
    expect(new Set(hints).size).toBe(2);
  });

  it("should_tell_every_duplicate_apart_by_one_labeled_field", async () => {
    const orders = createTestAdmin(
      [
        lumen.list("customers", [
          { id: 1, name: "Ada Park", tier: "gold", created_at: "2026-10-01T09:00:00Z" },
          { id: 2, name: "Ada Park", tier: "basic", created_at: "2026-11-02T09:00:00Z" },
          { id: 3, name: "Bo Lin", tier: "gold", created_at: "2026-11-03T09:00:00Z" },
          { id: 4, name: "Bo Lin", tier: "gold", created_at: "2026-11-04T09:00:00Z" },
        ]),
      ],
      {
        resources: {
          customers: {
            fields: { tier: { type: "enum", enumValues: ["gold", "basic"] } },
          },
        },
      },
    );
    await renderShell("/pick", {
      admin: orders,
      pages: [
        {
          path: "/pick",
          element: (
            <RecordOptions
              target={orders.resource("customers")}
              selected={[]}
              label="Customers"
              onPick={() => undefined}
            />
          ),
        },
      ],
    });
    await expect.poll(() => document.querySelectorAll('[data-slot="option-hint"]').length).toBe(4);

    const hints = [...document.querySelectorAll('[data-slot="option-hint"]')].map(
      (hint) => hint.textContent ?? "",
    );
    expect(hints.every((hint) => hint.startsWith("Created at"))).toBe(true);
  });

  const PEOPLE = [
    { id: 1, name: "Bo Lin", email: "bo@lin.test" },
    { id: 2, name: "Ada Park", email: "ada@park.test" },
  ];

  function picker(sorts: string[] = []) {
    const people = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/customers`, ({ request }) => {
        sorts.push(new URL(request.url).searchParams.get("sort") ?? "");
        return HttpResponse.json({ data: PEOPLE, meta: { total: PEOPLE.length } });
      }),
    ]);
    return renderShell("/pick", {
      admin: people,
      pages: [
        {
          path: "/pick",
          element: (
            <RecordOptions
              target={people.resource("customers")}
              selected={["1"]}
              label="Customers"
              onPick={() => undefined}
            />
          ),
        },
      ],
    });
  }

  it("should_ask_for_options_in_name_order", async () => {
    const sorts: string[] = [];
    const { screen } = await picker(sorts);
    await expect.element(screen.getByText("Bo Lin")).toBeVisible();

    expect(sorts[0]).toBe("name");
  });

  it("should_mark_and_focus_the_current_value", async () => {
    const { screen } = await picker();
    await expect.element(screen.getByText("Bo Lin")).toBeVisible();

    const current = screen.getByRole("option", { name: "Bo Lin" }).element();
    await expect.poll(() => current.hasAttribute("data-active")).toBe(true);
    expect(current.querySelector('[data-slot="option-check"]')).not.toBeNull();
  });

  it("should_show_and_mark_a_current_value_beyond_the_first_page", async () => {
    const people = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/customers`, () =>
        HttpResponse.json({ data: PEOPLE, meta: { total: 400 } }),
      ),
      lumen.record("customers", () => ({ id: 375, name: "Zoe Quint", email: "zoe@q.test" })),
    ]);
    const { screen } = await renderShell("/pick", {
      admin: people,
      pages: [
        {
          path: "/pick",
          element: (
            <RecordOptions
              target={people.resource("customers")}
              selected={["375"]}
              label="Customers"
              onPick={() => undefined}
            />
          ),
        },
      ],
    });

    const current = screen.getByRole("option", { name: "Zoe Quint" });
    await expect.element(current).toBeVisible();
    expect(current.element().getAttribute("aria-selected")).toBe("true");
  });

  it("should_hide_the_old_list_while_a_search_waits", async () => {
    const { screen } = await picker();
    await expect.element(screen.getByText("Bo Lin")).toBeVisible();

    await userEvent.keyboard("z");

    expect(screen.getByText("Searching…").query()).not.toBeNull();
    expect(document.querySelector('[role="listbox"]:not([hidden])')).toBeNull();
  });
});
