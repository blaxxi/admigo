import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SEGMENTS = [
  { id: "s1", name: "Wholesale" },
  { id: "s2", name: "Retail" },
];

afterEach(() => cleanup());

function related(): string {
  return document.querySelector('[data-slot="related-list"]')?.textContent ?? "";
}

describe("derived values of related rows", () => {
  it("should_look_up_labels_in_a_list_of_the_parent_record", async () => {
    await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park", segments: SEGMENTS })),
          lumen.list("orders", [order(1, { customer_id: 4, segment_ids: ["s2", "s1"] })]),
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: { relations: { orders: { columns: ["number", "segments"] } } },
            orders: {
              fields: {
                segments: {
                  type: "list",
                  label: "Segments",
                  items: {
                    name: "segment",
                    type: "string",
                    label: "Segment",
                    nullable: false,
                    readOnly: true,
                    required: false,
                  },
                  derive: {
                    lookup: {
                      ids: "segment_ids",
                      from: "$parent.segments",
                      key: "id",
                      label: "name",
                    },
                  },
                },
              },
            },
          },
        },
      ),
    });

    await expect.poll(related).toContain("Retail");
    expect(related()).not.toContain("Empty");
  });
});
