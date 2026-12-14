import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const MAKES = [
  { id: 33, name: "Acorn", supplier_id: 2 },
  { id: 35, name: "Alder Wood", supplier_id: null },
];

function makes(paginated: boolean) {
  const resource = makeResource({
    name: "makes",
    path: "/makes",
    listing: { paginated },
    operations: { list: true, get: false, create: false, update: true, delete: false },
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "name" }),
      makeField({ name: "supplier_id", type: "integer", nullable: true }),
    ],
  });
  const fake = fakeAdapter({ list: () => Promise.resolve({ items: MAKES }) });
  const admin = createAdmin(resolveConfig(makeGenerated({ resources: [resource] })), {
    adapter: fake.adapter,
  });
  return { resource: admin.resource("makes"), calls: fake.calls };
}

describe("records of whole lists without an item route", () => {
  it("should_open_a_record_from_its_list_row_when_the_list_is_whole", async () => {
    const { resource, calls } = makes(false);

    const record = await resource.get(35);

    expect(resource.def.operations.get).toBe(true);
    expect(record).toEqual(MAKES[1]);
    expect(calls.some((call) => call.method === "get")).toBe(false);
  });

  it("should_reject_not_found_when_no_row_has_the_id", async () => {
    const { resource } = makes(false);

    await expect(resource.load(99)).rejects.toMatchObject({ kind: "notFound" });
  });

  it("should_keep_records_closed_when_the_list_is_paginated", () => {
    const { resource } = makes(true);

    expect(resource.def.operations.get).toBe(false);
  });
});
