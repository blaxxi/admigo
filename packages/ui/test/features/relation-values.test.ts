import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { withRelationValues } from "../../src/features/filter-list/ui/relation-filter";
import { createQueryClient } from "../../src/shared/api";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";

const CATEGORY = 3;

describe("relation filter values", () => {
  it("should_name_the_picked_record_when_its_first_lookup_is_cancelled", async () => {
    const admin = createTestAdmin([
      lumen.list("categories", [{ id: CATEGORY, name: "Bulbs", parent_id: null }]),
    ]);
    const client = createQueryClient({ onUnauthorized: () => undefined });
    const def = admin.resource("products").def;
    const [field] = withRelationValues(admin, client, def, [
      { id: "category_id", label: "Category", type: "text" },
    ]);

    const pending = field?.resolveValues?.([String(CATEGORY)]);
    await client.cancelQueries();

    await expect(pending).resolves.toEqual([{ value: String(CATEGORY), label: "Bulbs" }]);
  });

  it("should_name_a_picked_record_that_lies_beyond_the_option_list", async () => {
    const far = 9001;
    const ada = { id: far, name: "Ada Lovelace", email: "ada@lumen.test" };
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/customers`, ({ request }) =>
        HttpResponse.json({
          data: new URL(request.url).search.includes(String(far)) ? [ada] : [],
          meta: { total: 0 },
        }),
      ),
      lumen.record("customers", () => ada),
    ]);
    const client = createQueryClient({ onUnauthorized: () => undefined });
    const def = admin.resource("orders").def;
    const [field] = withRelationValues(admin, client, def, [
      { id: "customer_id", label: "Customer", type: "text" },
    ]);

    await expect(field?.resolveValues?.([String(far)])).resolves.toEqual([
      { value: String(far), label: "Ada Lovelace" },
    ]);
  });
});
