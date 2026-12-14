import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { AdmigoApp } from "../../src";
import { createTestAdmin } from "../factories";
import { emptyLists } from "../shell";
import "../../src/app/styles/styles.css";

type Spec = typeof lumenStoreSpec;

afterEach(() => vi.restoreAllMocks());

function memosSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  const memo = {
    type: "object",
    properties: { id: { type: "integer" }, body: { type: "string" } },
    required: ["id", "body"],
  };
  spec.paths["/orders/{order}/memos"] = {
    get: {
      operationId: "orders.memos.index",
      parameters: [{ name: "order", in: "path", required: true, schema: { type: "integer" } }],
      responses: {
        "200": {
          description: "OK",
          content: {
            "application/json": {
              schema: { type: "object", properties: { data: { type: "array", items: memo } } },
            },
          },
        },
      },
    },
  };
  return spec as unknown as Spec;
}

describe("display settings warnings", () => {
  it("should_warn_once_when_a_display_map_is_keyed_by_a_relation_name", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const admin = createTestAdmin(emptyLists(), {}, {}, memosSpec());
    const relation = admin.config.resources
      .flatMap((resource) => resource.relations ?? [])
      .find((candidate) => candidate.resource === "orders-memos");
    expect(relation?.name).not.toBe("orders-memos");

    await render(
      <AdmigoApp admin={admin} display={{ lists: { [relation?.name ?? ""]: { rowTones: [] } } }} />,
    );

    await expect
      .poll(() => warn.mock.calls.filter(([text]) => String(text).includes("orders-memos")))
      .toHaveLength(1);
  });

  it("should_stay_quiet_when_display_maps_name_resources", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const admin = createTestAdmin(emptyLists(), {}, {}, memosSpec());

    await render(<AdmigoApp admin={admin} display={{ lists: { "orders-memos": {} } }} />);

    expect(warn.mock.calls.filter(([text]) => String(text).includes("display."))).toEqual([]);
  });
});
