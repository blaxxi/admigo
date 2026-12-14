import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { jsonResponse } from "../fake-fetch.js";
import spec from "../fixtures/scramble-namespaces.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000/admin-api";

function introspect() {
  const warnings: string[] = [];
  const config = introspectOpenApi(spec, {
    specUrl: `${BASE}/openapi.json`,
    baseUrl: BASE,
    mapping: "laravel",
    onWarning: (message) => warnings.push(message),
  });
  return { config, warnings };
}

const { config, warnings } = introspect();

function resourceOf(name: string) {
  const resource = config.resources.find((r) => r.name === name);
  if (resource === undefined)
    throw new Error(`missing resource ${name}: ${config.resources.map((r) => r.name).join(", ")}`);
  return resource;
}

function fieldOf(resource: string, name: string) {
  const field = resourceOf(resource).fields.find((f) => f.name === name);
  if (field === undefined) throw new Error(`missing field ${resource}.${name}`);
  return field;
}

describe("list params without a template", () => {
  it("should_bind_a_plural_array_param_to_the_singular_field_as_a_membership_filter", () => {
    expect(fieldOf("user-orders", "status").filterParams).toEqual({ in: "statuses" });
    expect(fieldOf("user-orders", "payment_status").filterParams).toEqual({
      in: "payment_statuses",
    });
    expect(fieldOf("users", "role").filterParams).toEqual({ eq: "role", in: "roles" });
    expect(fieldOf("users", "id").filterParams).toEqual({ in: "ids" });
  });

  it("should_read_nullable_array_params_as_arrays", () => {
    expect(fieldOf("users", "role").filterOps).toEqual(["eq", "in"]);
  });

  it("should_turn_a_bare_from_to_pair_into_one_date_range_filter", () => {
    expect(fieldOf("feedback", "date")).toMatchObject({
      type: "date",
      filterOps: ["lte", "gte"],
      filterParams: { gte: "from", lte: "to" },
      absentFrom: ["list", "record", "create", "update"],
    });
  });

  it("should_turn_derived_range_params_into_one_range_filter", () => {
    expect(fieldOf("users", "days_since_activity")).toMatchObject({
      type: "integer",
      filterOps: ["lte", "gte"],
      filterParams: { gte: "days_since_activity_from", lte: "days_since_activity_to" },
    });
  });

  it("should_offer_scalar_params_without_a_field_as_filters", () => {
    expect(fieldOf("referral-awards", "referrer_id")).toMatchObject({
      filterOps: ["eq"],
      filterParams: { eq: "referrer_id" },
    });
  });

  it("should_leave_free_text_params_without_a_field_unset_and_say_so", () => {
    expect(resourceOf("users").listing?.ignored).toEqual(["phone_prefix"]);
    expect(warnings).toContainEqual(
      expect.stringContaining('GET /users: list parameter "phone_prefix" matches no field'),
    );
  });

  it("should_map_a_sort_field_and_direction_param_pair", () => {
    expect(resourceOf("users").listing?.sort).toEqual({
      param: "sort_by",
      directionParam: "sort_direction",
    });
  });
});

describe("list params at runtime", () => {
  const empty = {
    data: [],
    links: {},
    meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
  };

  async function requested(resource: string, query: Parameters<typeof createQuery>[0]) {
    const resolved = resolveConfig(config);
    const urls: string[] = [];
    const fetch = (input: Parameters<typeof globalThis.fetch>[0]) => {
      urls.push(new Request(input).url);
      return Promise.resolve(jsonResponse(empty));
    };
    const adapter = createRestAdapter(resolved, { mapping: "laravel", fetch });
    await adapter.list(resourceOf(resource), createQuery(query));
    return new URL(urls[0] ?? "").searchParams;
  }

  it("should_list_an_object_keyed_by_name_as_rows", async () => {
    const resolved = resolveConfig(config);
    const body = { google: { connected: true, identifier: "ops" } };
    const fetch = () => Promise.resolve(jsonResponse(body));
    const adapter = createRestAdapter(resolved, { mapping: "laravel", fetch });

    const result = await adapter.list(resourceOf("service-accounts"), createQuery());

    expect(result.items).toEqual([{ key: "google", connected: true, identifier: "ops" }]);
  });

  it("should_send_the_sort_field_and_direction_as_two_params", async () => {
    const params = await requested("users", { sort: [{ field: "created_at", dir: "desc" }] });

    expect(params.get("sort_by")).toBe("created_at");
    expect(params.get("sort_direction")).toBe("desc");
    expect(params.has("sort")).toBe(false);
  });

  it("should_send_membership_and_range_filters_to_their_declared_params", async () => {
    const params = await requested("users", {
      filters: [
        { field: "role", op: "in", value: ["admin", "editor"] },
        { field: "days_since_activity", op: "gte", value: 7 },
      ],
    });

    expect(params.getAll("roles[]")).toEqual(["admin", "editor"]);
    expect(params.get("days_since_activity_from")).toBe("7");
  });
});

describe("resource namespaces", () => {
  it("should_keep_the_path_prefix_in_the_resource_name", () => {
    expect(resourceOf("flow-cards")).toMatchObject({ path: "/flow/cards", label: "Flow cards" });
    expect(resourceOf("flow-team").path).toBe("/flow/team");
    expect(resourceOf("contest-winners").path).toBe("/contest/winners");
  });

  it("should_keep_both_collections_when_only_the_prefix_tells_them_apart", () => {
    expect(resourceOf("documents").path).toBe("/documents");
    expect(resourceOf("flow-documents").path).toBe("/flow/documents");
  });

  it("should_not_repeat_a_prefix_the_leaf_already_names", () => {
    expect(resourceOf("daily-stats").path).toBe("/stats/daily-stats");
  });

  it("should_keep_unprefixed_names_as_they_are", () => {
    expect(resourceOf("users").path).toBe("/users");
    expect(resourceOf("user-groups-users-ids").path).toBe("/user-groups/{userGroup}/users-ids");
  });
});

describe("report endpoints and keyed maps", () => {
  it("should_mark_list_only_statistics_as_report_data", () => {
    expect(resourceOf("daily-stats").kind).toBe("report");
    expect(resourceOf("users").kind).toBeUndefined();
    expect(resourceOf("flow-team").kind).toBeUndefined();
  });

  it("should_read_an_object_keyed_by_name_as_rows_with_a_key", () => {
    const accounts = resourceOf("service-accounts");

    expect(accounts).toMatchObject({ idField: "key", listing: { items: "", entries: true } });
    expect(accounts.fields.map((field) => field.name)).toEqual(["key", "connected", "identifier"]);
  });
});
