import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, OperationDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { FormField } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const CHUNKS = "chunks.index";
const FIRST = { page: 1, bbox: [0, 0, 0.5, 0.5] };
const SECOND = { page: 2, bbox: [0.5, 0.5, 1, 1] };
const THIRD = { page: 3, bbox: [0, 0, 1, 1] };

const chunksIndex: OperationDef = {
  id: CHUNKS,
  method: "get",
  path: "/chunks",
  label: "List chunks",
  tags: [],
  scope: "other",
  params: [],
};

function catalog(): Admin {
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
    invoke: async () => ({
      data: [
        { id: 7, text: "Setup", regions: [FIRST, SECOND] },
        { id: 8, text: "Scoring", regions: [THIRD] },
      ],
    }),
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [],
    operations: [chunksIndex],
  });
  return createAdmin(config, { adapter });
}

const BASE = { nullable: false, readOnly: false, required: true } as const;

function Picker({ initial }: { readonly initial: readonly Row[] }) {
  const form = useForm<Row>({ defaultValues: { regions: initial } });
  const value: unknown = useWatch({ control: form.control, name: "regions" });
  return (
    <FormProvider {...form}>
      <FormField
        name="regions"
        field={{
          type: "list",
          label: "Regions",
          items: {
            ...BASE,
            name: "region",
            type: "object",
            label: "Region",
            fields: [
              { ...BASE, name: "page", type: "integer", label: "Page" },
              {
                ...BASE,
                name: "bbox",
                type: "list",
                label: "Box",
                items: { ...BASE, name: "edge", type: "number", label: "Edge" },
              },
            ],
          },
          options: {
            kind: "operation",
            operationId: CHUNKS,
            path: "data[].regions",
            labelField: "Page {page} · {$parent.text}",
          },
        }}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </FormProvider>
  );
}

function shown(): unknown {
  return JSON.parse(document.querySelector('[data-testid="value"]')?.textContent ?? "null");
}

describe("options for a list of objects", () => {
  it("should_check_nested_items_without_ids_into_the_list_as_objects", async () => {
    await renderShell("/pick", {
      admin: catalog(),
      pages: [{ path: "/pick", element: <Picker initial={[SECOND]} /> }],
    });

    const group = page.getByRole("group", { name: "Regions" });
    await expect.element(group.getByRole("checkbox", { name: "Page 2 · Setup" })).toBeChecked();
    await group.getByRole("checkbox", { name: "Page 3 · Scoring" }).click();
    await group.getByRole("checkbox", { name: "Page 2 · Setup" }).click();

    await expect.poll(shown).toEqual([THIRD]);
    await expect.element(group.getByRole("checkbox", { name: "Page 1 · Setup" })).not.toBeChecked();
  });
});
