import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import type { RecordFormProps } from "../../../src/features/edit-record/ui/record-form";
import { formatIssue } from "../../../src/shared/i18n";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = RecordFormProps["onSubmit"];

const TWO_KILOBYTES = 2048;
const MIN_ZONE_HEIGHT_PX = 32;
const PIXEL = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

async function attachmentForm(onSubmit: Submit = async () => undefined) {
  const admin = createTestAdmin(
    [],
    {
      resources: {
        sources: {
          label: "Sources",
          path: "/sources",
          idField: "id",
          operations: { list: true, get: true, create: true, update: true, delete: false },
          fields: [
            field("id", "integer", { readOnly: true }),
            field("file", "file", { label: "Manual", writeOnly: true }),
            field("cover", "image", { label: "Cover", writeOnly: true }),
          ],
        },
      },
    },
    {},
    undefined,
    { formatIssue },
  );
  return renderWithProviders(
    <RecordForm
      form={admin.resource("sources").form("create")}
      fieldLabel={(shown) => shown.label}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Add source"
      resource="sources"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

function manual(): File {
  return new File([new Uint8Array(TWO_KILOBYTES)], "manual.pdf", { type: "application/pdf" });
}

function cover(): File {
  return new File([PIXEL], "cover.png", { type: "image/png" });
}

function zoneOf(input: Element): HTMLElement {
  const zone = input.closest<HTMLElement>('[data-slot="file-picker"]');
  if (zone === null) throw new Error("The file input sits outside a file picker.");
  return zone;
}

describe("file picker", () => {
  it("should_draw_a_drop_zone_when_no_file_is_chosen", async () => {
    const screen = await attachmentForm();

    const input = screen.getByLabelText("Manual").element();
    const zone = zoneOf(input);

    expect(input.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    expect(zone.getBoundingClientRect().height).toBeGreaterThanOrEqual(MIN_ZONE_HEIGHT_PX);
    expect(zone.textContent).toContain("Drop a file here or choose one");
  });

  it("should_ask_for_an_image_when_the_field_holds_a_picture", async () => {
    const screen = await attachmentForm();

    const zone = zoneOf(screen.getByLabelText("Cover").element());

    expect(zone.textContent).toContain("Drop an image here or choose one");
  });

  it("should_name_the_chosen_file_with_its_size", async () => {
    const screen = await attachmentForm();

    await userEvent.upload(screen.getByLabelText("Manual"), manual());

    await expect.element(screen.getByText("manual.pdf")).toBeVisible();
    await expect.element(screen.getByText("2 kB")).toBeVisible();
  });

  it("should_preview_a_chosen_image", async () => {
    const screen = await attachmentForm();

    await userEvent.upload(screen.getByLabelText("Cover"), cover());

    await expect.element(screen.getByRole("img", { name: "cover.png" })).toBeVisible();
  });

  it("should_send_nothing_when_the_chosen_file_is_removed", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await attachmentForm(onSubmit);
    await userEvent.upload(screen.getByLabelText("Manual"), manual());

    await screen.getByRole("button", { name: "Remove manual.pdf" }).click();
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.element(screen.getByText("manual.pdf")).not.toBeInTheDocument();
    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty("file", expect.any(File));
  });

  it("should_take_a_file_dropped_on_the_zone", async () => {
    const screen = await attachmentForm();
    const zone = zoneOf(screen.getByLabelText("Manual").element());
    const transfer = new DataTransfer();
    transfer.items.add(manual());

    zone.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );

    await expect.element(screen.getByText("manual.pdf")).toBeVisible();
  });
});
