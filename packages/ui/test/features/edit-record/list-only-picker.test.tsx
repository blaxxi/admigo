import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Id, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { RecordPicker } from "../../../src/entities/resource";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const PAGE = 10;
const LIST_ONLY = { list: true, get: false, create: true, update: true, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const publishers: ResourceDef = {
  name: "publishers",
  label: "Publishers",
  path: "publishers",
  idField: "id",
  fields: [field("id", "integer", { readOnly: true }), field("name", "string")],
  operations: LIST_ONLY,
};

const ROWS: readonly Row[] = Array.from({ length: 3 * PAGE }, (_, index) => ({
  id: index + 1,
  name: `Publisher ${String(index + 1)}`,
}));

function listOnly(): { readonly admin: Admin } {
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "none",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: [],
    }),
    list: async (_def, query) => {
      const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: PAGE };
      const start = (page.page - 1) * page.perPage;
      return { items: ROWS.slice(start, start + page.perPage), total: ROWS.length };
    },
    get: async () => {
      throw new Error("publishers have no single-record read");
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [publishers],
  });
  return { admin: createAdmin(config, { adapter }) };
}

function Held({ admin, initial }: { readonly admin: Admin; readonly initial: Id | null }) {
  const [value, setValue] = useState<Id | null>(initial);
  return (
    <RecordPicker
      id="publisher"
      target={admin.resource("publishers")}
      value={value}
      invalid={false}
      describedBy={undefined}
      compact={false}
      onChange={setValue}
      onBlur={() => undefined}
    />
  );
}

function renderHeld(admin: Admin, initial: Id | null) {
  return renderShell("/pick", {
    admin,
    pages: [{ path: "/pick", element: <Held admin={admin} initial={initial} /> }],
  });
}

describe("relation picker over a list-only resource", () => {
  it("should_keep_the_picked_record_when_the_target_has_no_single_read", async () => {
    const { admin } = listOnly();
    const { screen } = await renderHeld(admin, null);

    await screen.getByRole("button", { name: "Choose…" }).click();
    await screen.getByRole("option", { name: "Publisher 3" }).click();

    await expect.element(screen.getByRole("button", { name: "Publisher 3" })).toBeVisible();
  });

  it("should_find_a_current_value_by_listing_when_the_target_has_no_single_read", async () => {
    const { admin } = listOnly();
    const { screen } = await renderHeld(admin, 4);

    await expect.element(screen.getByRole("button", { name: "Publisher 4" })).toBeVisible();
  });
});
