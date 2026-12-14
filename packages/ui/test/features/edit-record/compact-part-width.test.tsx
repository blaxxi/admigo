import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const CONTENT_WIDTH = 416;
const FULL = 0.98;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

function plansAdmin() {
  return createTestAdmin([], {
    resources: {
      plans: {
        label: "Plans",
        path: "/plans",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [
          field("id", "integer", { readOnly: true }),
          field("limits", "object", {
            label: "Limits",
            fields: [
              field("per_minute", "integer", { label: "Per minute" }),
              field("starts_on", "date", { label: "Starts on" }),
            ],
          }),
        ],
      },
    },
  });
}

describe("short parts of a nested field in a compact form", () => {
  it("should_stretch_each_short_part_to_the_content_width", async () => {
    const admin = plansAdmin();
    await renderWithProviders(
      <div style={{ width: CONTENT_WIDTH }}>
        <RecordForm
          form={admin.resource("plans").form("create")}
          fieldLabel={(shown) => shown.label}
          enumLabel={(_field, value) => String(value)}
          submitLabel="Add plan"
          resource="plans"
          layout="dialog"
          onSubmit={async () => undefined}
        />
      </div>,
      { admin },
    );
    const shells = [...document.querySelectorAll('[data-slot="field-shell"]')];

    expect(shells).toHaveLength(2);
    for (const shell of shells)
      expect(shell.getBoundingClientRect().width).toBeGreaterThan(CONTENT_WIDTH * FULL);
  });
});
