import type { FieldDef } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { createTestAdmin } from "../../factories";
import { LUMEN_BASE_URL } from "../../msw/lumen";
import lumenStoreSpec from "../../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };

function uploadsSpec(): typeof lumenStoreSpec {
  const spec = structuredClone(lumenStoreSpec);
  Reflect.set(spec.paths, "/uploads", {
    post: {
      operationId: "uploads.store",
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              required: ["file"],
              properties: { file: { type: "string", format: "binary" } },
            },
          },
        },
      },
      responses: {
        "200": {
          description: "Stored",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { path: { type: "string" }, url: { type: "string" } },
              },
            },
          },
        },
      },
    },
  });
  return spec;
}
import { controlHeight, heightOf } from "../../control-scale";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const PHOTOS: FieldDef = {
  name: "photos",
  label: "Photos",
  type: "list",
  nullable: true,
  readOnly: false,
  required: false,
  items: {
    name: "photo",
    label: "Photo",
    type: "object",
    nullable: false,
    readOnly: false,
    required: true,
    fields: [
      {
        name: "path",
        label: "Path",
        type: "string",
        nullable: false,
        readOnly: false,
        required: true,
      },
      {
        name: "kind",
        label: "Kind",
        type: "enum",
        enumValues: ["dispatch", "damage"],
        nullable: false,
        readOnly: false,
        required: true,
      },
      {
        name: "source",
        label: "Source",
        type: "string",
        nullable: true,
        readOnly: true,
        required: false,
      },
    ],
  },
  upload: {
    operation: "uploads.store",
    key: "path",
    url: "url",
    groupBy: "kind",
    readOnlyWhen: { field: "source", op: "eq", value: "integration" },
  },
};

function Photos({
  initial,
  onChange,
}: {
  readonly initial: unknown;
  readonly onChange: (v: unknown) => void;
}) {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <FieldInput
      id="photos"
      field={PHOTOS}
      label="Photos"
      value={value}
      invalid={false}
      describedBy={undefined}
      compact={false}
      enumLabel={String}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      onBlur={vi.fn()}
    />
  );
}

describe("staged uploads", () => {
  it("should_upload_the_file_first_and_keep_its_key_in_the_active_group", async () => {
    const onChange = vi.fn();
    const admin = createTestAdmin(
      [
        http.post(`${LUMEN_BASE_URL}/uploads`, () =>
          HttpResponse.json({ path: "uploads/a.jpg", url: "https://cdn.example.com/a.jpg" }),
        ),
      ],
      {},
      {},
      uploadsSpec(),
    );
    const screen = await renderWithProviders(<Photos initial={[]} onChange={onChange} />, {
      admin,
    });

    await screen.getByRole("tab", { name: "damage" }).click();
    const picker = document.querySelector<HTMLInputElement>(
      '[data-slot="staged-upload"] input[type="file"]',
    );
    if (picker === null) throw new Error("No file input.");
    await screen
      .getByLabelText(/Upload Photos/u)
      .upload(new File(["x"], "a.jpg", { type: "image/jpeg" }));

    await expect
      .poll(() => onChange.mock.lastCall?.[0])
      .toEqual([{ path: "uploads/a.jpg", kind: "damage" }]);
  });

  it("should_keep_items_from_an_integration_read_only", async () => {
    await renderWithProviders(
      <Photos
        initial={[
          { path: "manual.jpg", kind: "dispatch" },
          { path: "feed.jpg", kind: "dispatch", source: "integration" },
        ]}
        onChange={vi.fn()}
      />,
      { admin: createTestAdmin() },
    );

    await expect.poll(() => document.querySelectorAll('[data-slot="staged-item"]').length).toBe(2);
    expect(
      document.querySelectorAll('[data-slot="staged-item"][data-read-only] button'),
    ).toHaveLength(0);
    expect(document.querySelectorAll('[data-slot="staged-item"] button')).toHaveLength(1);
  });

  it("should_size_the_remove_button_to_the_control_height", async () => {
    const screen = await renderWithProviders(
      <Photos initial={[{ path: "manual.jpg", kind: "dispatch" }]} onChange={vi.fn()} />,
      { admin: createTestAdmin() },
    );

    const remove = screen.getByRole("button", { name: "Remove manual.jpg" });
    await expect.element(remove).toBeVisible();
    expect(heightOf(remove.element())).toBe(controlHeight());
    expect(remove.element().getBoundingClientRect().width).toBe(controlHeight());
  });
});
