import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { AdapterCapabilities, DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordPicker } from "../../../src/entities/resource";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const FLEET_SIZE = 300;
const PAGE = 50;
const FAR = 250;
const OPERATIONS = { list: true, get: true, create: true, update: true, delete: true } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const vehicles: ResourceDef = {
  name: "vehicles",
  label: "Vehicles",
  path: "vehicles",
  idField: "id",
  fields: [
    field("id", "string", { readOnly: true, filterOps: ["eq", "in"] }),
    field("plate", "string", { filterOps: ["eq", "in", "contains"] }),
  ],
  globalSearch: { title: "plate" },
  operations: OPERATIONS,
};

function plate(index: number): string {
  return `FW-${String(index).padStart(4, "0")}`;
}

const FLEET: readonly Row[] = Array.from({ length: FLEET_SIZE }, (_, index) => ({
  id: `v-${index + 1}`,
  plate: plate(index + 1),
}));

interface Fleet {
  readonly admin: Admin;
  readonly seen: Query[];
  readonly release: () => void;
}

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => {
    const cell = String(row[filter.field] ?? "");
    if (filter.op === "contains") return cell.includes(String(filter.value));
    if (filter.op === "in")
      return Array.isArray(filter.value) && filter.value.map(String).includes(cell);
    return cell === String(filter.value);
  });
}

function fleet({
  capabilities = {},
  holdSearch = false,
}: {
  readonly capabilities?: Partial<AdapterCapabilities>;
  readonly holdSearch?: boolean;
} = {}): Fleet {
  const seen: Query[] = [];
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: true,
      total: false,
      filterOps: ["eq", "in", "contains"],
      ...capabilities,
    }),
    list: async (_def, query) => {
      seen.push(query);
      const searching = query.filters.length > 0 || (query.search ?? "") !== "";
      if (holdSearch && searching) await held;
      const rows = FLEET.filter(
        (row) => matches(row, query) && String(row["plate"]).includes(query.search ?? ""),
      );
      const after = query.page.kind === "cursor" ? Number(query.page.after ?? 0) : 0;
      const first = query.page.kind === "cursor" ? query.page.first : PAGE;
      const items = rows.slice(after, after + first);
      const next = after + first;
      return next < rows.length ? { items, nextCursor: String(next) } : { items };
    },
    get: async (_def, id) => {
      const row = FLEET.find((candidate) => candidate["id"] === id);
      if (row === undefined) throw new Error(`No vehicle ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [vehicles],
  });
  return { admin: createAdmin(config, { adapter }), seen, release };
}

async function renderPicker(admin: Admin, value: string | null, onCreate?: (term: string) => void) {
  return renderShell("/pick", {
    admin,
    pages: [
      {
        path: "/pick",
        element: (
          <RecordPicker
            id="vehicle"
            target={admin.resource("vehicles")}
            value={value}
            invalid={false}
            describedBy={undefined}
            compact={false}
            createLabel="New vehicle"
            onChange={() => undefined}
            onBlur={() => undefined}
            {...(onCreate === undefined ? {} : { onCreate })}
          />
        ),
      },
    ],
  });
}

describe("record picker", () => {
  it("should_show_the_current_value_when_it_lies_beyond_the_first_page", async () => {
    const { admin } = fleet();
    const { screen } = await renderPicker(admin, `v-${FAR}`);

    await expect.element(screen.getByRole("button", { name: plate(FAR) })).toBeVisible();
  });

  it("should_search_the_server_when_the_typed_record_is_not_loaded", async () => {
    const { admin, seen } = fleet();
    const { screen } = await renderPicker(admin, null);

    await screen.getByRole("button", { name: "Choose…" }).click();
    await userEvent.keyboard(plate(FAR));

    await expect.element(screen.getByRole("option", { name: plate(FAR) })).toBeVisible();
    expect(
      seen.some((query) =>
        query.filters.some(
          (filter) =>
            filter.field === "plate" && filter.op === "contains" && filter.value === plate(FAR),
        ),
      ),
    ).toBe(true);
  });

  it("should_use_the_adapter_search_when_the_backend_can_search", async () => {
    const { admin, seen } = fleet({ capabilities: { search: true } });
    const { screen } = await renderPicker(admin, null);

    await screen.getByRole("button", { name: "Choose…" }).click();
    await userEvent.keyboard(plate(FAR));

    await expect.element(screen.getByRole("option", { name: plate(FAR) })).toBeVisible();
    expect(seen.some((query) => query.search === plate(FAR))).toBe(true);
  });

  it("should_offer_to_create_only_after_the_server_search_found_nothing", async () => {
    const missing = "FW-9999";
    const { admin, release } = fleet({ holdSearch: true });
    const { screen } = await renderPicker(admin, null, () => undefined);

    await screen.getByRole("button", { name: "Choose…" }).click();
    await userEvent.keyboard(missing);

    await expect.element(screen.getByText("Searching…")).toBeVisible();
    expect(screen.getByText(`Create “${missing}”`).elements()).toEqual([]);
    release();
    await expect.element(screen.getByText(`Create “${missing}”`)).toBeVisible();
    await expect.element(screen.getByText("No matches")).toBeVisible();
  });

  it("should_load_the_next_page_when_the_list_is_scrolled_to_its_end", async () => {
    const { admin } = fleet();
    const { screen } = await renderPicker(admin, null);

    await screen.getByRole("button", { name: "Choose…" }).click();
    await expect.element(screen.getByRole("option", { name: plate(PAGE) })).toBeInTheDocument();
    const list = screen.getByRole("listbox").element();
    list.scrollTop = list.scrollHeight;
    list.dispatchEvent(new Event("scroll"));

    await expect
      .element(screen.getByRole("option", { name: plate(PAGE + 1), exact: true }))
      .toBeInTheDocument();
  });
});
