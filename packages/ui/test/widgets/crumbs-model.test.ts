import { describe, expect, it } from "vitest";
import {
  buildCrumbs,
  crumbKey,
  foldCrumbs,
  nestedParents,
} from "../../src/widgets/app-shell/model/crumbs";
import type { Crumb } from "../../src/widgets/app-shell/model/crumbs";
import { createTestAdmin } from "../factories";

const admin = createTestAdmin();
const MAX_VISIBLE = 3;

function orders() {
  const found = admin.resources.find(({ def }) => def.name === "orders");
  if (found === undefined) throw new Error("No orders resource.");
  return found.def;
}

function kinds(crumbs: readonly Crumb[]): readonly string[] {
  return crumbs.map((crumb) => crumb.kind);
}

describe("crumbs", () => {
  it("should_start_at_the_workspace_when_listing_a_resource", () => {
    expect(kinds(buildCrumbs({ resource: orders() }))).toEqual(["workspace", "resource"]);
  });

  it("should_end_with_the_view_when_a_saved_view_is_open", () => {
    const view = { id: "refunded", name: "Refunded" };

    const crumbs = buildCrumbs({ resource: orders(), view });

    expect(kinds(crumbs)).toEqual(["workspace", "resource", "view"]);
    expect(crumbs.at(-1)).toMatchObject({ kind: "view", name: "Refunded" });
  });

  it("should_put_the_ancestors_between_the_resource_and_a_nested_record", () => {
    const ancestors = [
      { id: "1", name: "Lighting" },
      { id: "2", name: "Desk lamps" },
    ];

    const crumbs = buildCrumbs({ resource: orders(), id: "3", ancestors });

    expect(kinds(crumbs)).toEqual(["workspace", "resource", "ancestor", "ancestor", "record"]);
    expect(crumbs.map(crumbKey)).toContain("ancestor:orders:2");
  });

  it("should_start_at_the_workspace_when_a_record_is_open", () => {
    expect(kinds(buildCrumbs({ resource: orders(), id: "489" }))).toEqual([
      "workspace",
      "resource",
      "record",
    ]);
  });

  it("should_name_home_after_the_workspace_on_the_dashboard", () => {
    expect(kinds(buildCrumbs({ home: true }))).toEqual(["workspace", "home"]);
  });

  it("should_add_the_mode_after_the_resource_when_creating", () => {
    expect(kinds(buildCrumbs({ resource: orders(), mode: "create" }))).toEqual([
      "workspace",
      "resource",
      "create",
    ]);
  });

  it("should_add_the_mode_after_the_record_when_editing", () => {
    expect(kinds(buildCrumbs({ resource: orders(), id: "489", mode: "edit" }))).toEqual([
      "workspace",
      "resource",
      "record",
      "edit",
    ]);
  });

  it("should_keep_the_workspace_when_no_resource_matches", () => {
    expect(kinds(buildCrumbs({}))).toEqual(["workspace"]);
  });

  it("should_keep_every_crumb_when_the_trail_is_short", () => {
    const crumbs = buildCrumbs({ resource: orders(), view: { id: "a", name: "A" } });

    expect(foldCrumbs(crumbs, MAX_VISIBLE)).toEqual({ head: crumbs, hidden: [], tail: [] });
  });

  it("should_fold_the_middle_when_the_trail_is_long", () => {
    const crumbs: Crumb[] = [
      { kind: "workspace" },
      { kind: "resource", def: orders() },
      { kind: "record", def: orders(), id: "1" },
      { kind: "edit" },
    ];

    const folded = foldCrumbs(crumbs, MAX_VISIBLE);

    expect(kinds(folded.head)).toEqual(["workspace"]);
    expect(kinds(folded.hidden)).toEqual(["resource", "record"]);
    expect(kinds(folded.tail)).toEqual(["edit"]);
  });
});

describe("nested record crumbs", () => {
  const base = {
    idField: "id",
    fields: [],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
  const products = { ...base, name: "products", label: "Products", path: "/products" };
  const bundles = {
    ...base,
    name: "bundles",
    label: "Bundles",
    path: "/products/{product}/bundles",
    idField: "_key",
    key: ["product_id", "id"],
  };

  it("should_put_the_parent_resource_and_record_before_a_nested_record", () => {
    const parents = nestedParents([products, bundles], bundles, "[7,3]");

    expect(parents).toEqual([{ def: products, id: "7" }]);
    const crumbs = buildCrumbs({
      resource: bundles,
      id: "[7,3]",
      parents: [{ def: products, id: "7", name: "Cedar" }],
    });
    expect(crumbs.map((crumb) => crumbKey(crumb))).toEqual([
      "workspace",
      "resource:products",
      "ancestor:products:7",
      "resource:bundles",
      "record",
    ]);
  });
});
