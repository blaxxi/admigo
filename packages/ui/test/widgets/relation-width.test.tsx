import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { useAdmin } from "../../src/shared/api";
import { useFormat, useLabel } from "../../src/shared/i18n";
import type { Row } from "../../src/widgets/resource-table/model/columns";
import { measureIdeal, tableFonts } from "../../src/widgets/resource-table/model/measure";
import type { Measured } from "../../src/widgets/resource-table/model/measure";
import { createTestAdmin } from "../factories";
import { renderWithProviders } from "../render";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "10000000-0000-4000-8000-000000000001";
const TASK = "40000000-0000-4000-8000-000000000001";
const AUTHOR = "20000000-0000-4000-8000-000000000001";
const RELATION_MAX_PX = 240;

describe("relation column width", () => {
  it("should_not_size_a_relation_column_by_its_raw_key", async () => {
    const comments = Array.from({ length: 3 }, (_, index) => ({
      id: `c${index}`,
      organization_id: ORG,
      task_id: TASK,
      author_id: AUTHOR,
      body: "Looks good",
      created_at: "2026-11-02T10:00:00Z",
      updated_at: "2026-11-02T10:00:00Z",
    }));
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin({
        comments,
        profiles: [{ id: AUTHOR, name: "Maya Chen", avatar_url: null }],
        tasks: [],
      }),
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("Maya Chen").first()).toBeVisible();

    const author = [...document.querySelectorAll("table[role=grid] thead th")].find((th) =>
      th.textContent?.includes("Author"),
    );

    expect(author?.getBoundingClientRect().width).toBeLessThanOrEqual(RELATION_MAX_PX);
  });

  it("should_widen_a_relation_column_to_names_loaded_after_the_rows", async () => {
    const title = "Write tests for plagiarism warnings";
    const comments = [
      {
        id: "c1",
        organization_id: ORG,
        task_id: TASK,
        author_id: AUTHOR,
        body: "Looks good",
        created_at: "2026-11-02T10:00:00Z",
        updated_at: "2026-11-02T10:00:00Z",
      },
    ];
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin({
        comments,
        profiles: [{ id: AUTHOR, name: "Maya Chen", avatar_url: null }],
        tasks: [{ id: TASK, organization_id: ORG, title, status: "todo" }],
      }),
      viewport: { width: 1440, height: 900 },
    });
    const name = screen.getByText(title).first();
    await expect.element(name).toBeVisible();

    await expect
      .poll(() => {
        const text = name.element();
        return text.scrollWidth <= text.clientWidth;
      })
      .toBe(true);
  });
});

const PENDING_KEY = "pending-7";

function MeasureProbe({
  rows,
  onMeasured,
}: {
  readonly rows: readonly Row[];
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resources.find((resource) => resource.def.name === "orders")?.def;
  const field = def?.fields.find((candidate) => candidate.name === "customer_id");
  if (def === undefined || field === undefined) return null;
  const column = {
    id: field.name,
    field,
    kind: "relation" as const,
    sortable: false,
    read: (row: Row) => row[field.name],
  };
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      column,
      "Customer",
      rows,
      {
        def,
        related: (name) => admin.resources.find((resource) => resource.def.name === name)?.def,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

async function measured(rows: readonly Row[]): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <MeasureProbe
      rows={rows}
      onMeasured={(value) => {
        result = value;
      }}
    />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("relation column measure", () => {
  it("should_not_measure_a_short_key_whose_record_is_still_loading", async () => {
    const empty = await measured([]);

    const pending = await measured([{ customer_id: PENDING_KEY }]);

    expect(pending).toEqual(empty);
  });
});

const CATEGORY = { id: 3, name: "Brass desk lamps", parent_id: 2 };
const HIERARCHY = {
  resources: {
    categories: {
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
  },
};
const PATH_TEXT_PX = 80;

function PathProbe({
  path,
  onMeasured,
}: {
  readonly path: readonly string[];
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resources.find((resource) => resource.def.name === "products")?.def;
  const field = def?.fields.find((candidate) => candidate.name === "category_id");
  if (def === undefined || field === undefined) return null;
  const column = {
    id: field.name,
    field,
    kind: "relation" as const,
    sortable: false,
    read: (row: Row) => row[field.name],
  };
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      column,
      "Category",
      [{ category_id: CATEGORY.id }],
      {
        def,
        related: (name) => admin.resources.find((resource) => resource.def.name === name)?.def,
        cached: () => CATEGORY,
        ancestors: () => path,
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

async function measuredPath(path: readonly string[]): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <PathProbe
      path={path}
      onMeasured={(value) => {
        result = value;
      }}
    />,
    { admin: createTestAdmin([], HIERARCHY) },
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("hierarchical relation measure", () => {
  it("should_measure_the_whole_ancestor_path_of_a_nested_record", async () => {
    const short = await measuredPath(["L"]);

    const long = await measuredPath(["Lighting and lamps", "Desk lamps"]);

    expect(long.content - short.content).toBeGreaterThan(PATH_TEXT_PX);
  });
});

const NOTE_ROOM_PX = 56;

function PhonesProbe({
  rows,
  onMeasured,
}: {
  readonly rows: readonly Row[];
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resources.find((resource) => resource.def.name === "customers")?.def;
  const field = def?.fields.find((candidate) => candidate.name === "phones");
  if (def === undefined || field === undefined) return null;
  const column = {
    id: field.name,
    field,
    kind: "list" as const,
    sortable: false,
    read: (row: Row) => row[field.name],
  };
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      column,
      "Phones",
      rows,
      {
        def,
        related: () => undefined,
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

async function measuredPhones(rows: readonly Row[]): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <PhonesProbe
      rows={rows}
      onMeasured={(value) => {
        result = value;
      }}
    />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

describe("list column measure", () => {
  it("should_measure_a_short_phone_label_by_its_text", async () => {
    const bare = await measuredPhones([{ phones: [{ number: "+442079460015" }] }]);

    const noted = await measuredPhones([{ phones: [{ label: "home", number: "+442079460015" }] }]);

    expect(noted.content - bare.content).toBeGreaterThan(0);
    expect(noted.content - bare.content).toBeLessThan(NOTE_ROOM_PX);
  });
});

const UNITS = {
  name: "units",
  label: "Units",
  type: "integer" as const,
  nullable: false,
  readOnly: true,
  required: false,
};

function NumberProbe({
  rows,
  onMeasured,
}: {
  readonly rows: readonly Row[];
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resources.find((resource) => resource.def.name === "orders")?.def;
  if (def === undefined) return null;
  const field = UNITS;
  const column = {
    id: field.name,
    field,
    kind: "number" as const,
    sortable: false,
    read: (row: Row) => row[field.name],
  };
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      column,
      "#",
      rows,
      {
        def,
        related: () => undefined,
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

async function measuredNumber(rows: readonly Row[]): Promise<Measured> {
  let result: Measured | undefined;
  await renderWithProviders(
    <NumberProbe
      rows={rows}
      onMeasured={(value) => {
        result = value;
      }}
    />,
  );
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing measured.");
  return result;
}

const DIGITS = 888_888;
const VALUE_ROOM_PX = 28;

function drawnWidth(text: string): number {
  const probe = document.createElement("span");
  probe.className = "tabular-nums";
  probe.style.position = "absolute";
  probe.style.fontSize = "13px";
  probe.textContent = text;
  document.body.append(probe);
  const drawn = probe.getBoundingClientRect().width;
  probe.remove();
  return drawn;
}

describe("number column measure", () => {
  it("should_measure_digits_as_the_theme_draws_them", async () => {
    const measured = await measuredNumber([{ units: DIGITS }]);

    const drawn = drawnWidth(new Intl.NumberFormat("en").format(DIGITS));

    expect(Math.abs(measured.content - VALUE_ROOM_PX - drawn)).toBeLessThanOrEqual(1);
  });
});

const COUNT_HEADER = "Tasks assigned to them";
const COUNT_PX = 150;

function CountProbe({
  onMeasured,
}: {
  readonly onMeasured: (measured: Measured) => void;
}): ReactElement | null {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const def = admin.resources.find((resource) => resource.def.name === "orders")?.def;
  if (def === undefined) return null;
  const field = {
    name: "tasks",
    label: COUNT_HEADER,
    type: "integer" as const,
    nullable: false,
    readOnly: true,
    required: false,
  };
  const column = {
    id: field.name,
    field,
    kind: "number" as const,
    sortable: true,
    read: (row: Row) => row[field.name],
  };
  const { family, mono } = tableFonts();
  onMeasured(
    measureIdeal(
      column,
      COUNT_HEADER,
      [{ tasks: 0 }, { tasks: 119 }],
      {
        def,
        related: () => undefined,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now: new Date(0),
        fonts: 0,
        locale: "en",
      },
      mono,
    ),
  );
  return null;
}

describe("count column measure", () => {
  it("should_size_a_count_column_to_its_whole_header_on_one_line", async () => {
    let result: Measured | undefined;
    await renderWithProviders(
      <CountProbe
        onMeasured={(value) => {
          result = value;
        }}
      />,
      { admin: createTestAdmin([]) },
    );
    await expect.poll(() => result).toBeDefined();

    expect(result?.content).toBeGreaterThan(COUNT_PX);
    expect(Math.abs((result?.header ?? 0) - (result?.content ?? 0))).toBeLessThanOrEqual(1);
  });
});
