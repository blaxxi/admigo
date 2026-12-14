import { restOptions } from "../src/overrides.js";
import { AdminError, createAdmin, createQuery } from "@admigo/core";
import type {
  AdminForm,
  FieldDef,
  GeneratedConfig,
  OperationDef,
  ResolvedConfig,
  ResourceDef,
} from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { createRestAdapter } from "@admigo/core/openapi";
import { crc32 } from "node:zlib";
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import { LUMEN_URL, fetchSpec, introspect, loadConfig, waitForServer } from "../src/lumen.js";
import type { LumenConfig, LumenOperation, LumenResource } from "../src/lumen.js";
import { generated } from "../src/lumen.generated.js";
import { createSession } from "../src/session.js";

type RestAdapter = ReturnType<typeof createRestAdapter>;

const PASSWORD = "password";
const ADMIN_EMAIL = "admin@lumen.test";
const SUPPORT_EMAIL = "support@lumen.test";
const SEEDED_PRODUCTS = 240;
const SEEDED_TAG = "Handcrafted";
const PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const UNICODE_SEARCH = "Café & Co";
const UNICODE_PRODUCT_NAME = "Café & Co desk lamp, brass";
const CSRF_MISMATCH_STATUS = 419;
const FORBIDDEN_STATUS = 403;
const CONFLICT_STATUS = 409;
const UNPROCESSABLE_STATUS = 422;
const UNREACHABLE_URL = "http://127.0.0.1:9";
const CENTS_PER_UNIT = 100;
const UNKNOWN_PRODUCT_ID = 999999;
const ONE_CENT = 1;
const IGNORED_VALIDATE_ONLY = {
  query: { dry_run: "1" },
  confirm: { header: "X-Dry-Run-Confirmed" },
};
const ORDERED_STATUSES = ["active", "archived"];
const UNREACHABLE_RESOURCE: ResourceDef = {
  name: "products",
  label: "Products",
  path: "/products",
  idField: "id",
  fields: [],
  operations: { list: true, get: true, create: true, update: true, delete: true },
};
const RUN_ID = Date.now();
const PNG_1X1 = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);

const PNG_IEND_LENGTH = 12;
const PNG_CHUNK_OVERHEAD = 12;
const LARGE_UPLOAD_BYTES = 3 * 1024 * 1024;

let sequence = 0;

function uniqueLabel(prefix: string): string {
  sequence += 1;
  return `${prefix} ${RUN_ID}-${sequence}`;
}

function uniqueEmail(): string {
  sequence += 1;
  return `contract-${RUN_ID}-${sequence}@lumen.test`;
}

function pngImage(): Blob {
  return new Blob([PNG_1X1], { type: "image/png" });
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeAndData = new Uint8Array([...new TextEncoder().encode(type), ...data]);
  const chunk = new Uint8Array(PNG_CHUNK_OVERHEAD + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(typeAndData, 4);
  view.setUint32(chunk.length - 4, crc32(typeAndData));
  return chunk;
}

function largePngImage(totalBytes: number): Blob {
  const header = PNG_1X1.subarray(0, PNG_1X1.length - PNG_IEND_LENGTH);
  const end = PNG_1X1.subarray(PNG_1X1.length - PNG_IEND_LENGTH);
  const keyword = new TextEncoder().encode("Comment\0");
  const paddingLength = totalBytes - PNG_1X1.length - PNG_CHUNK_OVERHEAD - keyword.length;
  const text = new Uint8Array(keyword.length + paddingLength).fill("x".charCodeAt(0));
  text.set(keyword);
  return new Blob([header, pngChunk("tEXt", text), end], { type: "image/png" });
}

function resource(config: LumenConfig, name: LumenResource): ResourceDef {
  const found = config.resources.find((r) => r.name === name);
  if (found === undefined) throw new Error(`Resource ${name} was not introspected`);
  return found;
}

function operation(config: LumenConfig, id: LumenOperation): OperationDef {
  const found = config.operations.find((o) => o.id === id);
  if (found === undefined) throw new Error(`Operation ${id} was not introspected`);
  return found;
}

function field(r: ResourceDef, name: string): FieldDef {
  const found = r.fields.find((f) => f.name === name);
  if (found === undefined) throw new Error(`Field ${r.name}.${name} was not introspected`);
  return found;
}

function numberOf(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number") throw new Error(`Expected ${key} to be a number`);
  return value;
}

function stringOf(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new Error(`Expected ${key} to be a string`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}

function arrayOf(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error("Expected a JSON array");
  return value;
}

function idsOf(items: readonly Record<string, unknown>[]): number[] {
  return items.map((item) => numberOf(item, "id"));
}

function firstRecord(items: readonly Record<string, unknown>[]): Record<string, unknown> {
  const first = items[0];
  if (first === undefined) throw new Error("Expected at least one row");
  return first;
}

function firstId(items: readonly Record<string, unknown>[]): number {
  return numberOf(firstRecord(items), "id");
}

function toCents(amount: number): number {
  return Math.round(amount * CENTS_PER_UNIT);
}

function refundableBalance(order: Record<string, unknown>): number {
  const remaining = toCents(numberOf(order, "total")) - toCents(numberOf(order, "refunded"));
  return remaining / CENTS_PER_UNIT;
}

function justOverRefundableBalance(order: Record<string, unknown>): number {
  return (toCents(refundableBalance(order)) + ONE_CENT) / CENTS_PER_UNIT;
}

function formatIssueCode(issue: { readonly code: string; readonly field: string }): string {
  return `${issue.code}:${issue.field}`;
}

async function issueMessages(
  schema: AdminForm["schema"] | AdminForm["fieldSchemas"][string] | undefined,
  value: unknown,
): Promise<readonly string[]> {
  if (schema === undefined) throw new Error("Expected a form schema");
  const result = await schema["~standard"].validate(value);
  return (result.issues ?? []).map((issue) => issue.message);
}

async function rejection(promise: Promise<unknown>, kind: AdminError["kind"]): Promise<AdminError> {
  const outcome = await promise.then(
    () => new Error(`Expected an AdminError of kind ${kind}, but the request succeeded`),
    (error: unknown) => error,
  );
  if (!(outcome instanceof AdminError)) throw outcome;
  expect(outcome.kind).toBe(kind);
  return outcome;
}

async function staffAdapter(config: ResolvedConfig, email: string): Promise<RestAdapter> {
  const session = createSession(LUMEN_URL);
  await session.login(email, PASSWORD);
  return createRestAdapter(config, { ...restOptions, fetch: session.fetch });
}

describe("transport errors", () => {
  it("should_raise_network_error_when_api_is_unreachable", async () => {
    const unreachable = createRestAdapter({
      dataSource: { kind: "rest", baseUrl: UNREACHABLE_URL },
      operations: [],
      resources: [UNREACHABLE_RESOURCE],
    });

    await rejection(unreachable.list(UNREACHABLE_RESOURCE, createQuery()), "network");
  });
});

describe("Admigo core against the Lumen Store API", () => {
  let config: LumenConfig;
  let introspected: GeneratedConfig;
  let admin: RestAdapter;
  let support: RestAdapter;
  let products: ResourceDef;
  let customers: ResourceDef;
  let orders: ResourceDef;
  let tags: ResourceDef;
  let categoryId: number;
  const createdProductIds: number[] = [];

  async function createProduct(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const product = await admin.create(products, {
      category_id: categoryId,
      description: { en: "A warm light for the home." },
      ...data,
      name: typeof data["name"] === "string" ? { en: data["name"] } : data["name"],
    });
    createdProductIds.push(numberOf(product, "id"));
    return product;
  }

  beforeAll(async () => {
    await waitForServer();
    const session = createSession(LUMEN_URL);
    introspected = introspect(await fetchSpec(session.fetch));
    config = loadConfig();
    products = resource(config, "products");
    customers = resource(config, "customers");
    orders = resource(config, "orders");
    tags = resource(config, "tags");
    admin = await staffAdapter(config, ADMIN_EMAIL);
    support = await staffAdapter(config, SUPPORT_EMAIL);
    const categories = await admin.list(resource(config, "categories"), createQuery());
    categoryId = firstId(categories.items);
  });

  afterAll(async () => {
    if (admin === undefined) return;
    for (const id of createdProductIds) await admin.delete(products, id);
  });

  describe("introspection", () => {
    it("should_find_shop_resources_and_operations_when_introspecting_spec", () => {
      expect(config.resources.map((r) => r.name)).toEqual([
        "api-keys",
        "categories",
        "customers",
        "orders",
        "products",
        "tags",
        "users",
      ]);
      const operationIds = config.operations.map((o) => o.id);
      expect(operationIds).toEqual(
        expect.arrayContaining(["products.bulkArchive", "orders.refund"]),
      );
    });

    it("should_match_generated_config_when_introspecting_live_spec", () => {
      expect(introspected.resources).toEqual(generated.resources);
      expect(introspected.operations).toEqual(generated.operations);
    });

    it("should_type_resource_and_operation_names_when_config_is_generated", () => {
      const typed = createAdmin(config, { adapter: admin });

      expectTypeOf(typed.resource)
        .parameter(0)
        .toEqualTypeOf<
          "api-keys" | "categories" | "customers" | "orders" | "products" | "tags" | "users"
        >();
      expectTypeOf(typed.operationForm).parameter(0).toEqualTypeOf<LumenOperation>();
      expectTypeOf(typed.invoke).parameter(0).toEqualTypeOf<LumenOperation>();
      expectTypeOf<"orders.refund" | "customers.checkEmail" | "me">().toExtend<LumenOperation>();
      expectTypeOf<"prodcts">().not.toExtend<LumenResource>();
      expectTypeOf<"orders.refnd">().not.toExtend<LumenOperation>();
      expect(typed.resource("products").def.name).toBe("products");
    });

    it("should_type_fields_sensibly_when_spec_has_payment_union_and_overrides", () => {
      expect(field(orders, "payment")).toMatchObject({ type: "json", nullable: true });
      expect(field(orders, "placed_on").type).toBe("date");
      expect(field(orders, "total").type).toBe("money");
      expect(field(products, "price").type).toBe("money");
    });

    it("should_read_sortable_fields_search_and_filters_when_introspecting_lists", () => {
      expect(field(orders, "refunded")).toMatchObject({ sortable: true, filterOps: ["gt"] });
      expect(field(orders, "status")).toMatchObject({ sortable: false, filterOps: ["eq"] });
      expect(orders.search).toBe(false);
      expect(products.search).toBe(true);
    });
  });

  describe("as admin", () => {
    it("should_return_first_page_and_total_when_listing_products", async () => {
      const page = await admin.list(products, createQuery());

      expect(page.items).toHaveLength(PAGE_SIZE);
      expect(page.total).toBe(SEEDED_PRODUCTS);
    });

    it("should_return_exactly_requested_rows_when_filtering_by_ids", async () => {
      const page = await admin.list(products, createQuery());
      const wanted = idsOf(page.items).filter((_, index) => index % 7 === 0);

      const result = await admin.list(
        products,
        createQuery({ filters: [{ field: "id", op: "eq", value: wanted }] }),
      );

      expect(idsOf(result.items).sort((a, b) => a - b)).toEqual([...wanted].sort((a, b) => a - b));
    });

    it("should_return_records_in_request_order_when_getting_many_products", async () => {
      const result = await admin.getMany(products, [3, 1, 3, UNKNOWN_PRODUCT_ID]);

      expect(idsOf(result.records)).toEqual([3, 1]);
      expect(result.missing).toEqual([UNKNOWN_PRODUCT_ID]);
    });

    it("should_load_records_in_one_request_when_loading_through_the_facade", async () => {
      const getManyCalls: unknown[] = [];
      const counted: DataAdapter = {
        ...admin,
        getMany: (r, ids, opts) => {
          getManyCalls.push(ids);
          return admin.getMany(r, ids, opts);
        },
      };
      const handle = createAdmin(config, { adapter: counted }).resource("products");

      const loaded = await Promise.all([3, 1, UNKNOWN_PRODUCT_ID].map((id) => handle.load(id)));

      expect(loaded.map((record) => record?.["id"])).toEqual([3, 1, undefined]);
      expect(getManyCalls).toEqual([[3, 1, UNKNOWN_PRODUCT_ID]]);
    });

    it("should_return_only_that_customers_orders_when_listing_related_orders", async () => {
      const everyOrder = await admin.list(orders, createQuery());
      const customerId = numberOf(everyOrder.items[0] ?? {}, "customer_id");
      const handle = createAdmin(config, { adapter: admin }).resource("customers");

      const related = await handle.related("orders", customerId, createQuery());

      expect(related.items.length).toBeGreaterThan(0);
      expect(related.items.every((order) => order["customer_id"] === customerId)).toBe(true);
      expect(related.total).toBeLessThan(everyOrder.total ?? 0);
    });

    it("should_order_matching_rows_when_filtering_status_and_sorting_by_price", async () => {
      const result = await admin.list(
        products,
        createQuery({
          filters: [{ field: "status", op: "eq", value: "active" }],
          sort: [{ field: "price", dir: "desc" }],
          page: { kind: "offset", page: 1, perPage: MAX_PAGE_SIZE },
        }),
      );
      const prices = result.items.map((item) => numberOf(item, "price"));

      expect(result.items.length).toBeGreaterThan(0);
      expect(result.items.every((item) => item["status"] === "active")).toBe(true);
      expect(prices).toEqual([...prices].sort((a, b) => b - a));
    });

    it("should_find_seeded_product_when_searching_reserved_and_unicode_characters", async () => {
      const result = await admin.list(products, createQuery({ search: UNICODE_SEARCH }));

      expect(result.items.map((item) => recordOf(item["name"])["en"])).toContain(
        UNICODE_PRODUCT_NAME,
      );
    });

    it("should_find_seeded_product_when_searching_globally_through_the_facade", async () => {
      const result = await createAdmin(config, { adapter: admin }).search(UNICODE_SEARCH);

      expect(result.failed).toEqual([]);
      expect(result.hits).toContainEqual(
        expect.objectContaining({ resource: "products", title: UNICODE_PRODUCT_NAME }),
      );
    });

    it("should_create_update_and_delete_customer_when_data_is_valid", async () => {
      const created = await admin.create(customers, {
        name: uniqueLabel("Contract customer"),
        email: uniqueEmail(),
      });
      const id = numberOf(created, "id");
      const renamed = uniqueLabel("Renamed customer");

      const updated = await admin.update(customers, id, { name: renamed });
      await admin.delete(customers, id);

      expect(updated["name"]).toBe(renamed);
      await rejection(admin.get(customers, id), "notFound");
    });

    it("should_report_email_field_error_when_customer_email_is_taken", async () => {
      const email = uniqueEmail();
      const created = await admin.create(customers, { name: uniqueLabel("Original"), email });

      const error = await rejection(
        admin.create(customers, { name: uniqueLabel("Duplicate"), email }),
        "validation",
      );
      await admin.delete(customers, numberOf(created, "id"));

      expect(error.status).toBe(422);
      expect(error.fieldErrors?.["email"]?.length).toBeGreaterThan(0);
    });

    it("should_store_image_when_creating_product_with_png_blob", async () => {
      const product = await createProduct({
        name: uniqueLabel("Imaged product"),
        price: 12.5,
        status: "draft",
        image: pngImage(),
      });

      expect(stringOf(product, "image_url")).toMatch(/^https?:\/\//);
      expect(product["price"]).toBe(12.5);
    });

    it("should_store_image_when_upload_is_three_megabytes", async () => {
      const image = largePngImage(LARGE_UPLOAD_BYTES);

      const product = await createProduct({
        name: uniqueLabel("Large image product"),
        price: 30,
        status: "draft",
        image,
      });

      expect(image.size).toBe(LARGE_UPLOAD_BYTES);
      expect(stringOf(product, "image_url")).toMatch(/^https?:\/\//);
    });

    it("should_replace_image_when_updating_product_with_multipart", async () => {
      const product = await createProduct({
        name: uniqueLabel("Reimaged product"),
        price: 8,
        status: "draft",
        image: pngImage(),
      });
      const before = stringOf(product, "image_url");

      const updated = await admin.update(products, numberOf(product, "id"), {
        image: pngImage(),
      });

      const after = stringOf(updated, "image_url");
      expect(after).toMatch(/^https?:\/\//);
      expect(after).not.toBe(before);
    });

    it("should_report_mapped_filter_ops_when_mapping_extends_laravel", () => {
      expect(admin.capabilities(products).filterOps).toEqual(["eq", "gt", "in", "hasAny"]);
    });

    it("should_list_only_tagged_products_when_filtering_tags_by_membership", async () => {
      const tagged = (await admin.list(tags, createQuery())).items;
      const tagId = firstId(tagged.filter((tag) => Reflect.get(tag, "name") === SEEDED_TAG));

      const result = await admin.list(
        products,
        createQuery({ filters: [{ field: "tags", op: "hasAny", value: [tagId] }] }),
      );

      expect(result.total).toBeGreaterThan(0);
      expect(result.total).toBeLessThan(SEEDED_PRODUCTS);
      for (const item of result.items) {
        const linked: unknown = Reflect.get(item, "tags");
        const ids = Array.isArray(linked)
          ? linked.map((entry: unknown) => Number(Reflect.get(Object(entry), "id")))
          : [];
        expect(ids).toContain(tagId);
      }
    });

    it("should_list_refunded_orders_by_amount_when_filtering_refunded_above_zero", async () => {
      const result = await admin.list(
        orders,
        createQuery({
          filters: [{ field: "refunded", op: "gt", value: 0 }],
          sort: [{ field: "refunded", dir: "desc" }],
          page: { kind: "offset", page: 1, perPage: MAX_PAGE_SIZE },
        }),
      );
      const refunded = result.items.map((item) => numberOf(item, "refunded"));

      expect(refunded.length).toBeGreaterThan(0);
      expect(refunded.every((amount) => amount > 0)).toBe(true);
      expect(refunded).toEqual([...refunded].sort((a, b) => b - a));
    });

    it("should_report_native_aggregates_only_where_the_spec_declares_them", () => {
      expect(admin.capabilities(orders).aggregate).toBe("native");
      expect(admin.capabilities(products).aggregate).toBe("native");
      expect(admin.capabilities(customers).aggregate).toBe("native");
      expect(admin.capabilities(resource(config, "categories")).aggregate).toBeUndefined();
    });

    it("should_match_list_totals_when_counting_orders_by_status", async () => {
      const buckets = await admin.aggregate(orders, {
        metric: { fn: "count" },
        groupBy: { field: "status" },
      });
      const all = await admin.list(orders, createQuery());

      expect(buckets.reduce((sum, bucket) => sum + bucket.value, 0)).toBe(all.total);
      const paid = buckets.find((bucket) => bucket.key === "paid");
      const listed = await admin.list(
        orders,
        createQuery({ filters: [{ field: "status", op: "eq", value: "paid" }] }),
      );
      expect(paid?.value).toBe(listed.total);
    });

    it("should_key_monthly_revenue_by_month_start_in_ascending_order", async () => {
      const buckets = await admin.aggregate(orders, {
        metric: { fn: "sum", field: "total" },
        groupBy: { field: "placed_on", bucket: "month" },
        filters: [{ field: "status", op: "eq", value: "shipped" }],
      });
      const keys = buckets.map((bucket) => bucket.key ?? "");

      expect(keys.length).toBeGreaterThan(0);
      expect(keys.every((key) => /^\d{4}-\d{2}-01$/.test(key))).toBe(true);
      expect([...keys].sort()).toEqual(keys);
      expect(buckets.every((bucket) => bucket.value > 0)).toBe(true);
    });

    it("should_reject_undeclared_groupings_without_a_request", async () => {
      const pending = admin.aggregate(products, {
        metric: { fn: "count" },
        groupBy: { field: "created_at", bucket: "day" },
      });

      await expect(pending).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
    });

    it("should_report_native_bulk_when_products_offer_selection_operations", () => {
      expect(admin.capabilities(products)).toMatchObject({
        bulk: "native",
        selectAllMatching: true,
      });
      expect(admin.capabilities(orders).bulk).toBe("fanout");
    });

    it("should_update_only_matching_rows_and_report_failures_when_bulk_updating_by_query", async () => {
      const marker = uniqueLabel("Bulk batch");
      const priced = await createProduct({ name: `${marker} priced`, price: 10, status: "draft" });
      const free = await createProduct({ name: `${marker} free`, price: 0, status: "draft" });
      const excluded = await createProduct({ name: `${marker} kept`, price: 5, status: "draft" });

      const result = await admin.updateMany(
        products,
        {
          kind: "query",
          query: createQuery({ search: marker }),
          except: [numberOf(excluded, "id")],
        },
        { status: "active" },
      );

      expect(result.succeeded).toEqual([numberOf(priced, "id")]);
      expect(result.failed.map(({ id, error }) => [id, error.kind, error.status])).toEqual([
        [numberOf(free, "id"), "validation", UNPROCESSABLE_STATUS],
      ]);
      expect(result.failed[0]?.error.message).toMatch(/\S/);
      const kept = await admin.get(products, numberOf(excluded, "id"));
      expect(kept["status"]).toBe("draft");
    });

    it("should_report_conflict_per_row_when_bulk_deleting_products_with_orders", async () => {
      const order = await admin.get(
        orders,
        firstId((await admin.list(orders, createQuery())).items),
      );
      const [line] = arrayOf(order["lines"]);
      if (line === undefined) throw new Error(`Order ${numberOf(order, "id")} has no lines`);
      const ordered = numberOf(recordOf(line), "product_id");
      const unordered = await admin.create(products, {
        category_id: categoryId,
        name: { en: uniqueLabel("Unordered") },
        description: { en: "A brass desk lamp." },
        price: 4,
        status: "draft",
      });
      const unorderedId = numberOf(unordered, "id");

      const result = await admin.deleteMany(products, { kind: "ids", ids: [ordered, unorderedId] });

      expect(result.succeeded).toEqual([unorderedId]);
      expect(result.failed.map(({ id, error }) => [id, error.kind, error.status])).toEqual([
        [ordered, "conflict", CONFLICT_STATUS],
      ]);
      await rejection(admin.get(products, unorderedId), "notFound");
      expect(numberOf(await admin.get(products, ordered), "id")).toBe(ordered);
    });

    it("should_reject_refund_amount_when_it_exceeds_refundable_balance", async () => {
      const paid = await admin.list(
        orders,
        createQuery({ filters: [{ field: "status", op: "eq", value: "paid" }] }),
      );
      const orderId = firstId(paid.items);
      const order = await admin.get(orders, orderId);

      const error = await rejection(
        admin.invoke(operation(config, "orders.refund"), {
          path: { order: orderId },
          body: {
            amount: justOverRefundableBalance(order),
            reason: "Contract over-refund",
          },
        }),
        "validation",
      );

      expect(error.fieldErrors?.["amount"]?.length).toBeGreaterThan(0);
      expect(error.formError).toEqual(expect.stringMatching(/\S/));
    });

    it("should_return_current_user_when_invoking_me", async () => {
      const me = recordOf(await admin.invoke(operation(config, "me")));

      expect(recordOf(me["data"])["email"]).toBe(ADMIN_EMAIL);
    });
  });

  describe("validation", () => {
    function form(adapter: RestAdapter, name: LumenResource, mode: "create" | "update"): AdminForm {
      return createAdmin(config, { adapter, formatIssue: formatIssueCode })
        .resource(name)
        .form(mode);
    }

    async function orderedProductId(): Promise<number> {
      for (const orderId of idsOf((await admin.list(orders, createQuery())).items)) {
        const lines = arrayOf((await admin.get(orders, orderId))["lines"]);
        const productIds = lines.map((line) => numberOf(recordOf(line), "product_id"));
        const { records } = await admin.getMany(products, productIds);
        const published = records.find((record) => record["status"] !== "draft");
        if (published !== undefined) return numberOf(published, "id");
      }
      throw new Error("Expected an ordered product that is not a draft");
    }

    async function customerCountWithEmail(email: string): Promise<number> {
      return (await admin.list(customers, createQuery({ search: email }))).total ?? 0;
    }

    it("should_report_validate_only_capability_when_preset_is_configured", () => {
      expect(admin.capabilities(customers).validateOnly).toBe(true);
      expect(form(admin, "customers", "create").validation).toMatchObject({
        mode: "both",
        server: true,
        rules: "none",
      });
    });

    it("should_validate_customer_without_saving_when_validating_on_server", async () => {
      const email = uniqueEmail();

      await form(admin, "customers", "create").validateOnServer({
        name: uniqueLabel("Validated customer"),
        email,
      });

      expect(await customerCountWithEmail(email)).toBe(0);
    });

    it("should_report_taken_email_when_validating_on_server", async () => {
      const taken = stringOf(
        firstRecord((await admin.list(customers, createQuery())).items),
        "email",
      );

      const error = await rejection(
        form(admin, "customers", "create").validateOnServer({
          name: uniqueLabel("Duplicate"),
          email: taken,
        }),
        "validation",
      );

      expect(error.status).toBe(UNPROCESSABLE_STATUS);
      expect(Object.keys(error.fieldErrors ?? {})).toEqual(["email"]);
    });

    it("should_ignore_unlisted_fields_when_validating_listed_fields", async () => {
      const values = {
        name: { en: uniqueLabel("Listed product") },
        price: -1,
        category_id: categoryId,
      };
      const productForm = form(admin, "products", "create");

      await productForm.validateOnServer(values, { fields: ["name"] });
      const error = await rejection(
        productForm.validateOnServer(values, { fields: ["price"] }),
        "validation",
      );

      expect(Object.keys(error.fieldErrors ?? {})).toEqual(["price"]);
      const created = await admin.list(products, createQuery({ search: values.name.en }));
      expect(created.total).toBe(0);
    });

    it("should_forbid_validation_when_support_validates_product_create", async () => {
      const error = await rejection(
        form(support, "products", "create").validateOnServer({
          name: uniqueLabel("Forbidden product"),
          price: 5,
          status: "draft",
          category_id: categoryId,
        }),
        "forbidden",
      );

      expect(error.status).toBe(FORBIDDEN_STATUS);
    });

    it("should_report_possible_save_when_api_ignores_validate_only_marker", async () => {
      const session = createSession(LUMEN_URL);
      await session.login(ADMIN_EMAIL, PASSWORD);
      const ignoring = createRestAdapter(config, {
        ...restOptions,
        validateOnly: IGNORED_VALIDATE_ONLY,
        fetch: session.fetch,
      });
      const email = uniqueEmail();

      try {
        const error = await rejection(
          form(ignoring, "customers", "create").validateOnServer({
            name: uniqueLabel("Saved by mistake"),
            email,
          }),
          "server",
        );

        expect(error.delivery).toBe("answered");
        expect(error.message).toMatch(/may have been saved/);
        expect(await customerCountWithEmail(email)).toBe(1);
      } finally {
        const saved = await admin.list(customers, createQuery({ search: email }));
        for (const id of idsOf(saved.items)) await admin.delete(customers, id);
      }
    });

    it("should_reject_taken_email_and_accept_own_when_checking_field", async () => {
      const [own, other] = (await admin.list(customers, createQuery())).items;
      if (own === undefined || other === undefined) throw new Error("Expected two customers");
      const updateForm = form(admin, "customers", "update");
      const id = numberOf(own, "id");

      await updateForm.checkField("email", { email: stringOf(own, "email") }, { id });
      const error = await rejection(
        updateForm.checkField("email", { email: stringOf(other, "email") }, { id }),
        "validation",
      );

      expect(updateForm.fields.find((f) => f.name === "email")?.check).toMatchObject({
        operationId: "customers.checkEmail",
      });
      expect(error.fieldErrors?.["email"]?.length).toBeGreaterThan(0);
    });

    it("should_cap_refund_amount_when_loading_operation_rules", async () => {
      const paid = await admin.list(
        orders,
        createQuery({ filters: [{ field: "status", op: "eq", value: "paid" }] }),
      );
      const orderId = idsOf(paid.items).at(-1);
      if (orderId === undefined) throw new Error("Expected a paid order");
      const order = await admin.get(orders, orderId);
      const refundForm = createAdmin(config, {
        adapter: admin,
        formatIssue: formatIssueCode,
      }).operationForm("orders.refund");
      const reason = "Contract refund within rules";
      const refund = operation(config, "orders.refund");
      const tooShortReason = "no";

      const { form: merged, dropped } = await refundForm.withRuntimeRules({ id: orderId });
      const over = await issueMessages(merged.schema, {
        amount: justOverRefundableBalance(order),
        reason,
      });
      const within = await issueMessages(merged.schema, {
        amount: refundableBalance(order),
        reason,
      });
      const atMax = await rejection(
        admin.invoke(refund, {
          path: { order: orderId },
          body: { amount: refundableBalance(order), reason: tooShortReason },
        }),
        "validation",
      );
      const overMax = await rejection(
        admin.invoke(refund, {
          path: { order: orderId },
          body: { amount: justOverRefundableBalance(order), reason: tooShortReason },
        }),
        "validation",
      );
      const after = await admin.get(orders, orderId);

      expect(refundForm.validation.rules).toBe("record");
      expect(dropped).toEqual([]);
      expect(over).toEqual(["maximum:amount"]);
      expect(within).toEqual([]);
      expect(Object.keys(atMax.fieldErrors ?? {})).toEqual(["reason"]);
      expect(Object.keys(overMax.fieldErrors ?? {}).sort()).toEqual(["amount", "reason"]);
      expect(after["refunded"]).toBe(order["refunded"]);
    });

    it("should_reject_rules_without_request_when_operation_rules_lack_an_id", async () => {
      const error = await rejection(
        createAdmin(config, { adapter: admin }).operationForm("orders.refund").withRuntimeRules({}),
        "validation",
      );

      expect(error.delivery).toBe("notSent");
    });

    it("should_restrict_status_when_product_has_orders", async () => {
      const productId = await orderedProductId();
      const updateForm = form(admin, "products", "update");

      const record = await admin.get(products, productId);
      const { form: merged, dropped } = await updateForm.withRuntimeRules({ id: productId });
      const error = await rejection(
        admin.update(products, productId, { status: "draft" }),
        "validation",
      );

      expect(updateForm.validation.rules).toBe("record");
      expect(updateForm.fields.map((f) => f.name)).not.toContain("meta");
      expect(recordOf(record["meta"])).toEqual({
        rules: { status: { enumValues: ORDERED_STATUSES } },
      });
      expect(dropped).toEqual([]);
      expect(await issueMessages(merged.fieldSchemas["status"], "draft")).toEqual(["enum:status"]);
      expect(await issueMessages(merged.fieldSchemas["status"], "archived")).toEqual([]);
      expect(Object.keys(error.fieldErrors ?? {})).toEqual(["status"]);
    });

    it("should_keep_static_status_rules_when_product_has_no_orders", async () => {
      const product = await createProduct({
        name: uniqueLabel("Unordered rules"),
        price: 6,
        status: "active",
      });

      const { form: merged, dropped } = await form(admin, "products", "update").withRuntimeRules({
        id: numberOf(product, "id"),
      });

      expect(product["meta"]).toBeUndefined();
      expect(dropped).toEqual([]);
      expect(await issueMessages(merged.fieldSchemas["status"], "draft")).toEqual([]);
    });
  });

  describe("as support", () => {
    it("should_forbid_product_delete_when_user_lacks_permission", async () => {
      const product = await createProduct({
        name: uniqueLabel("Protected"),
        price: 3,
        status: "draft",
      });

      const error = await rejection(support.delete(products, numberOf(product, "id")), "forbidden");

      expect(error.status).toBe(403);
    });

    it("should_forbid_bulk_archive_when_user_lacks_permission", async () => {
      const product = await createProduct({
        name: uniqueLabel("Unarchived"),
        price: 3,
        status: "draft",
      });

      await rejection(
        support.invoke(operation(config, "products.bulkArchive"), {
          body: { ids: [numberOf(product, "id")] },
        }),
        "forbidden",
      );
    });

    it("should_forbid_bulk_delete_when_user_lacks_permission", async () => {
      const product = await createProduct({
        name: uniqueLabel("Undeleted"),
        price: 3,
        status: "draft",
      });

      const error = await rejection(
        support.deleteMany(products, { kind: "ids", ids: [numberOf(product, "id")] }),
        "forbidden",
      );

      expect(error.status).toBe(FORBIDDEN_STATUS);
    });
  });

  describe("session", () => {
    it("should_raise_unauthorized_when_csrf_token_is_missing", async () => {
      const session = createSession(LUMEN_URL);
      await session.login(ADMIN_EMAIL, PASSWORD);
      const withoutCsrf = createRestAdapter(config, { ...restOptions, fetch: session.withoutCsrf });

      const error = await rejection(
        withoutCsrf.create(customers, { name: uniqueLabel("No token"), email: uniqueEmail() }),
        "unauthorized",
      );

      expect(error.status).toBe(CSRF_MISMATCH_STATUS);
    });
  });
});
