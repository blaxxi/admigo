import { createAdmin, resolveConfig } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { Progress } from "../../../src";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: true, required: false } as const;
const READY: FieldDef = {
  ...BASE,
  name: "ready",
  label: "Ready",
  type: "integer",
  format: "progress",
  totalField: "chapters",
};
const DONE: FieldDef = {
  ...BASE,
  name: "pages",
  label: "Pages",
  type: "object",
  format: "progress",
};

async function cell(field: FieldDef, values: Readonly<Record<string, unknown>>) {
  const admin = createTestAdmin();
  await renderWithProviders(
    <span data-testid="value">
      <Cell def={admin.resource("orders").def} field={field} record={{ ...order(1), ...values }} />
    </span>,
    { admin },
  );
  const meter = document.querySelector('[data-testid="value"] [role="meter"]');
  return { meter, text: document.querySelector('[data-testid="value"]')?.textContent };
}

describe("progress values", () => {
  it("should_leave_out_the_count_when_the_label_is_hidden", async () => {
    await renderWithProviders(
      <span data-testid="bare">
        <Progress value={40} max={40} label="Pages checked" showLabel={false} />
      </span>,
    );

    const bare = document.querySelector('[data-testid="bare"]');
    expect(bare?.textContent).toBe("");
    expect(bare?.querySelector('[role="meter"]')?.getAttribute("aria-valuetext")).toBe("40 of 40");
  });

  it("should_show_a_count_against_its_total_field_as_a_meter", async () => {
    const { meter, text } = await cell(READY, { ready: 2, chapters: 6 });

    expect(meter?.getAttribute("aria-valuenow")).toBe("2");
    expect(meter?.getAttribute("aria-valuemax")).toBe("6");
    expect(text).toBe("2/6");
    expect(
      document.querySelector('[data-slot="progress"]')?.getAttribute("data-complete"),
    ).toBeNull();
  });

  it("should_read_completed_and_total_from_an_object_and_mark_it_complete", async () => {
    const { meter, text } = await cell(DONE, { pages: { completed: 4, total: 4 } });

    expect(meter?.getAttribute("aria-valuenow")).toBe("4");
    expect(text).toBe("4/4");
    expect(document.querySelector('[data-slot="progress"]')?.getAttribute("data-complete")).toBe(
      "",
    );
  });

  it("should_render_the_progress_block_on_its_own", async () => {
    await renderWithProviders(<Progress value={3} max={10} label="Chapters ready" />);

    const meter = document.querySelector('[role="meter"]');
    expect(meter?.getAttribute("aria-label")).toBe("Chapters ready");
    expect(meter?.getAttribute("aria-valuetext")).toBe("3 of 10");
    expect(document.querySelector('[data-slot="progress"]')?.textContent).toBe("3/10");
  });

  it("should_show_a_progress_object_as_a_record_fact", async () => {
    const field = (name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}) => ({
      ...BASE,
      name,
      label: name,
      type,
      ...extra,
    });
    const source = { id: 1, title: "Manual", pages: { completed: 3, total: 8 } };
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
      list: async () => ({ items: [source], total: 1 }),
      get: async () => source,
    };
    const config = resolveConfig({
      version: 1,
      dataSource: { kind: "memory", baseUrl: "memory:" },
      resources: [
        {
          name: "sources",
          label: "Sources",
          path: "sources",
          idField: "id",
          titleField: "title",
          fields: [
            field("id", "integer"),
            field("title", "string"),
            field("pages", "object", {
              format: "progress",
              fields: [field("completed", "integer"), field("total", "integer")],
            }),
          ],
          operations: { list: true, get: true, create: false, update: false, delete: false },
        },
      ],
    });
    await renderShell("/sources/1", { admin: createAdmin(config, { adapter }) });

    await expect
      .poll(() => document.querySelector('[data-slot="progress"]')?.textContent)
      .toBe("3/8");
  });
});
