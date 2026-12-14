import type { FieldDef, ResourceDef } from "@admigo/core";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Cell, cellKind } from "../../src/entities/resource";
import { cellText } from "../../src/entities/resource/model/cell-text";
import { useAdmin } from "../../src/shared/api";
import { useSettings } from "../../src/shared/config";
import { useFormat, useLabel } from "../../src/shared/i18n";
import type { Row } from "../../src/widgets/resource-table/model/columns";
import { measureIdeal, tableFonts } from "../../src/widgets/resource-table/model/measure";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false } as const;

interface Case {
  readonly kind: string;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly twin?: { readonly field: FieldDef; readonly value: unknown };
}

const CASES: readonly Case[] = [
  {
    kind: "id",
    field: { ...BASE, name: "id", type: "integer", label: "ID", prefix: "#" },
    value: 48213,
  },
  {
    kind: "number",
    field: { ...BASE, name: "weight", type: "number", label: "Weight", unit: "kg" },
    value: 1250,
  },
  {
    kind: "money",
    field: { ...BASE, name: "price", type: "money", label: "Price" },
    value: 1999.5,
  },
  {
    kind: "tag",
    field: {
      ...BASE,
      name: "state",
      type: "enum",
      label: "State",
      enumValues: ["awaiting_review"],
      enumLabels: { awaiting_review: "Awaiting a review from the team" },
      surfaces: { list: { enumLabels: { awaiting_review: "Review" } } },
    },
    value: "awaiting_review",
    twin: {
      field: {
        ...BASE,
        name: "state",
        type: "enum",
        label: "State",
        enumValues: ["awaiting_review"],
        enumLabels: { awaiting_review: "Review" },
      },
      value: "awaiting_review",
    },
  },
  {
    kind: "email",
    field: { ...BASE, name: "email", type: "email", label: "Email" },
    value: "marta.kuznecova@example.org",
  },
  {
    kind: "date",
    field: { ...BASE, name: "shipped_on", type: "date", label: "Shipped", dateStyle: "medium" },
    value: "2026-03-04",
  },
  {
    kind: "datetime",
    field: { ...BASE, name: "seen_at", type: "datetime", label: "Seen", timeStyle: "seconds" },
    value: "2026-03-04T10:20:30Z",
  },
  {
    kind: "code",
    field: {
      ...BASE,
      name: "sku",
      type: "string",
      format: "code",
      label: "SKU",
      transform: "uppercase",
    },
    value: "ab-12",
    twin: {
      field: { ...BASE, name: "sku", type: "string", format: "code", label: "SKU" },
      value: "AB-12",
    },
  },
  {
    kind: "text",
    field: { ...BASE, name: "locale", type: "string", label: "Locale" },
    value: "de",
    twin: {
      field: { ...BASE, name: "language", type: "string", label: "Language" },
      value: "German",
    },
  },
];

afterEach(() => cleanup());

interface Seen {
  readonly kind: string;
  readonly text: string | undefined;
  readonly widths: readonly number[];
}

function Probe({
  item,
  onSeen,
}: {
  readonly item: Case;
  readonly onSeen: (seen: Seen) => void;
}): ReactElement {
  const admin = useAdmin();
  const format = useFormat();
  const label = useLabel();
  const { statuses } = useSettings();
  const { family, mono } = tableFonts();
  const base = admin.resource("products").def;
  const defOf = (field: FieldDef): ResourceDef => ({ ...base, fields: [...base.fields, field] });
  const def = defOf(item.field);
  const kind = cellKind(def, item.field, statuses);
  const record = { [item.field.name]: item.value };
  const now = new Date();
  const width = (field: FieldDef, value: unknown): number =>
    measureIdeal(
      { id: field.name, field, kind, sortable: false, read: (row: Row) => row[field.name] },
      "",
      [{ [field.name]: value }],
      {
        def: defOf(field),
        related: () => undefined,
        cached: () => undefined,
        ancestors: () => [],
        format,
        label,
        family,
        now,
        fonts: 0,
        locale: "en",
      },
      mono,
    ).content;
  onSeen({
    kind,
    text: cellText(kind, item.field, record, { def, format, label, now }),
    widths:
      item.twin === undefined
        ? []
        : [width(item.field, item.value), width(item.twin.field, item.twin.value)],
  });
  return (
    <div data-testid="cell">
      <Cell def={def} field={item.field} record={record} />
    </div>
  );
}

async function seen(item: Case): Promise<Seen & { readonly shown: string }> {
  let result: Seen | undefined;
  await renderWithProviders(<Probe item={item} onSeen={(value) => (result = value)} />);
  await expect.poll(() => result).toBeDefined();
  if (result === undefined) throw new Error("Nothing seen.");
  return { ...result, shown: document.querySelector('[data-testid="cell"]')?.textContent ?? "" };
}

describe("cellText", () => {
  it.each(CASES)("should_match_the_rendered_cell_of_kind_$kind", async (item) => {
    const { kind, text, shown } = await seen(item);

    expect(kind).toBe(item.kind);
    expect(text).toBe(shown);
  });

  it.each(CASES.filter((item) => item.twin !== undefined))(
    "should_measure_the_shown_text_of_kind_$kind",
    async (item) => {
      const { widths } = await seen(item);

      expect(widths[0]).toBe(widths[1]);
    },
  );
});
