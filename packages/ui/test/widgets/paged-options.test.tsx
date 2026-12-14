import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, OperationDef } from "@admigo/core";
import type { DataAdapter, InvokeInput } from "@admigo/core/adapter";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { FormField } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const TARGETS = "targets.index";
const PER_PAGE = 2;
const TITLES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
const ROWS: readonly Row[] = TITLES.map((title, index) => ({ id: index + 1, title }));
const ECHO_ID = 5;

function param(name: string, type: FieldDef["type"]): OperationDef["params"][number] {
  return {
    name,
    in: "query",
    required: false,
    field: { name, type, label: name, nullable: true, readOnly: false, required: false },
  };
}

const targetsIndex: OperationDef = {
  id: TARGETS,
  method: "get",
  path: "/targets",
  label: "List targets",
  tags: [],
  scope: "other",
  params: [param("page", "integer"), param("per_page", "integer"), param("q", "string")],
};

const SOURCE = {
  kind: "operation",
  operationId: TARGETS,
  path: "data",
  valueField: "id",
  labelField: "title",
  paged: { perPage: PER_PAGE, lastPage: "meta.last_page" },
  searchParam: "q",
} as const;

function catalog(): { readonly admin: Admin; readonly asked: InvokeInput[] } {
  const asked: InvokeInput[] = [];
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["eq"],
    }),
    list: async () => ({ items: [], total: 0 }),
    get: async () => ({}),
    invoke: async (_operation, input = {}) => {
      asked.push(input);
      const term = String(input.query?.["q"] ?? "").toLowerCase();
      const found = ROWS.filter((row) => String(row["title"]).toLowerCase().includes(term));
      const at = Number(input.query?.["page"] ?? 1);
      const size = Number(input.query?.["per_page"] ?? found.length);
      return {
        data: found.slice((at - 1) * size, at * size),
        meta: { last_page: Math.max(1, Math.ceil(found.length / size)) },
      };
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [],
    operations: [targetsIndex],
  });
  return { admin: createAdmin(config, { adapter }), asked };
}

const TURNED = {
  ...SOURCE,
  paged: { ...SOURCE.paged, mode: "pages", previous: "Previous targets", next: "Next targets" },
} as const;

type Source = NonNullable<FieldDef["options"]>;

const HIDDEN_ID = 1;
const DISABLED_ID = 2;

function Picker({
  list = false,
  source = SOURCE,
}: {
  readonly list?: boolean;
  readonly source?: Source;
}) {
  const form = useForm<Row>({ defaultValues: { skip: HIDDEN_ID, target: list ? [] : null } });
  const value: unknown = useWatch({ control: form.control, name: "target" });
  return (
    <FormProvider {...form}>
      <FormField
        name="target"
        field={
          list
            ? {
                type: "list",
                label: "Targets",
                items: {
                  name: "item",
                  type: "integer",
                  label: "Target",
                  nullable: false,
                  readOnly: false,
                  required: true,
                },
                options: source,
              }
            : { type: "integer", label: "Target", options: source }
        }
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </FormProvider>
  );
}

async function render(list = false, source: Source = SOURCE) {
  const { admin, asked } = catalog();
  await renderShell("/pick", {
    admin,
    pages: [{ path: "/pick", element: <Picker list={list} source={source} /> }],
  });
  return asked;
}

function shown(): unknown {
  return JSON.parse(document.querySelector('[data-testid="value"]')?.textContent ?? "null");
}

const SCOPED = {
  ...TURNED,
  dependsOn: { field: "group", param: "group" },
  query: { ready: 1 },
} as const;

function ScopedPicker() {
  const form = useForm<Row>({ defaultValues: { group: null, target: null } });
  return (
    <FormProvider {...form}>
      <FormField
        name="group"
        field={{
          type: "string",
          label: "Group",
          options: { kind: "static", options: [{ value: "b", label: "Group B" }] },
        }}
      />
      <FormField name="target" field={{ type: "integer", label: "Target", options: SCOPED }} />
    </FormProvider>
  );
}

describe("paged option sources", () => {
  it("should_scope_a_standalone_field_by_the_surrounding_form_values_and_a_fixed_query", async () => {
    const { admin, asked } = catalog();
    await renderShell("/pick", {
      admin,
      pages: [{ path: "/pick", element: <ScopedPicker /> }],
    });

    await page.getByRole("combobox", { name: "Group" }).click();
    await page.getByRole("option", { name: "Group B" }).click();
    await page.getByRole("combobox", { name: "Target" }).click();

    await expect.element(page.getByRole("option", { name: "Alpha" })).toBeVisible();
    expect(asked.at(-1)?.query).toEqual({ ready: 1, group: "b", page: 1, per_page: PER_PAGE });
  });

  it("should_load_more_options_and_search_the_server_in_a_select", async () => {
    const asked = await render();

    await page.getByRole("combobox", { name: "Target" }).click();
    await expect.element(page.getByRole("option", { name: "Bravo" })).toBeVisible();
    expect(page.getByRole("option", { name: "Charlie" }).query()).toBeNull();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect.element(page.getByRole("option", { name: "Charlie" })).toBeVisible();
    expect(asked.map((input) => input.query?.["page"])).toEqual([1, 2]);

    await page.getByRole("combobox", { name: /^Search/ }).fill("ech");
    await expect.element(page.getByRole("option", { name: "Echo" })).toBeVisible();
    expect(asked.at(-1)?.query).toEqual({ page: 1, per_page: PER_PAGE, q: "ech" });
    await page.getByRole("option", { name: "Echo" }).click();

    await expect.poll(shown).toBe(ECHO_ID);
    await expect.element(page.getByRole("combobox", { name: "Target" })).toHaveTextContent("Echo");
  });

  it("should_load_more_options_into_a_checklist", async () => {
    await render(true);

    const group = page.getByRole("group", { name: "Targets" });
    await expect.element(group.getByText("Bravo")).toBeVisible();
    await group.getByRole("button", { name: "Show more" }).click();
    await group.getByText("Delta").click();

    await expect.poll(shown).toEqual([4]);
  });

  it("should_turn_option_pages_with_previous_and_next_in_a_select", async () => {
    const asked = await render(false, TURNED);

    await page.getByRole("combobox", { name: "Target" }).click();
    await expect.element(page.getByRole("option", { name: "Alpha" })).toBeVisible();
    await expect.element(page.getByText("1 / 3")).toBeVisible();
    await page.getByRole("button", { name: "Next targets" }).click();

    await expect.element(page.getByRole("option", { name: "Charlie" })).toBeVisible();
    expect(page.getByRole("option", { name: "Alpha" }).query()).toBeNull();
    expect(page.getByRole("button", { name: "Show more" }).query()).toBeNull();
    expect(asked.map((input) => input.query?.["page"])).toEqual([1, 2]);
    await page.getByRole("option", { name: "Charlie" }).click();
    await expect.poll(shown).toBe(3);
  });

  it("should_turn_option_pages_in_a_checklist_and_keep_the_picks", async () => {
    await render(true, TURNED);

    const group = page.getByRole("group", { name: "Targets" });
    await group.getByText("Bravo").click();
    await group.getByRole("button", { name: "Next targets" }).click();
    await group.getByText("Delta").click();
    await group.getByRole("button", { name: "Previous targets" }).click();

    await expect.element(group.getByText("Alpha")).toBeVisible();
    await expect.poll(shown).toEqual([2, 4]);
    expect(document.querySelector('[data-slot="option-unavailable"]')).toBeNull();
  });

  it("should_grey_out_the_options_disabledWhen_matches_in_a_paged_select", async () => {
    await render(false, {
      ...TURNED,
      disabledWhen: { field: "id", op: "eq", value: DISABLED_ID },
    });

    await page.getByRole("combobox", { name: "Target" }).click();

    await expect.element(page.getByRole("option", { name: "Alpha" })).toBeVisible();
    await expect
      .element(page.getByRole("option", { name: "Bravo" }))
      .toHaveAttribute("aria-disabled", "true");
  });

  it("should_leave_out_the_rows_hiddenWhen_matches_against_a_form_value", async () => {
    await render(false, {
      ...TURNED,
      hiddenWhen: { field: "id", op: "eq", valueField: "$form.skip" },
    });

    await page.getByRole("combobox", { name: "Target" }).click();

    await expect.element(page.getByRole("option", { name: "Bravo" })).toBeVisible();
    expect(page.getByRole("option", { name: "Alpha" }).query()).toBeNull();
  });

  it("should_leave_hidden_rows_out_of_a_paged_checklist", async () => {
    await render(true, {
      ...TURNED,
      hiddenWhen: { field: "id", op: "eq", valueField: "$form.skip" },
    });

    const group = page.getByRole("group", { name: "Targets" });
    await expect.element(group.getByText("Bravo")).toBeVisible();
    expect(group.getByText("Alpha").query()).toBeNull();
  });
});
