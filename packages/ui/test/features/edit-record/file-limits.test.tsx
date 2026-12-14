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

const MEBIBYTE = 1024 * 1024;
const LIMIT_BYTES = 2 * MEBIBYTE;
const HALF = 50;
const WHOLE = 100;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

async function sourceForm(onSubmit: Submit, uploadingLabel?: string) {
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
            field("file", "file", {
              label: "PDF file",
              writeOnly: true,
              file: { accept: ["application/pdf", ".epub"], maxBytes: LIMIT_BYTES },
            }),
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
      {...(uploadingLabel === undefined ? {} : { uploadingLabel })}
      resource="sources"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

function pdf(bytes: number, name = "rules.pdf", type = "application/pdf"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe("file limits", () => {
  it("should_offer_only_the_accepted_types_in_the_picker", async () => {
    const screen = await sourceForm(async () => undefined);

    await expect
      .element(screen.getByLabelText("PDF file"))
      .toHaveAttribute("accept", "application/pdf,.epub");
  });

  it("should_reject_a_file_over_the_limit_before_sending", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await sourceForm(onSubmit);

    await userEvent.upload(screen.getByLabelText("PDF file"), pdf(LIMIT_BYTES + 1));
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.element(screen.getByText("Choose a file up to 2 MB")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_reject_a_file_of_another_type_before_sending", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await sourceForm(onSubmit);

    await userEvent.upload(screen.getByLabelText("PDF file"), pdf(1, "cover.png", "image/png"));
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.element(screen.getByText("Choose a PDF or EPUB file")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_show_upload_progress_in_the_save_bar", async () => {
    let finish: () => void = () => undefined;
    const onSubmit = vi.fn<Submit>(async (_values, options) => {
      options?.onUploadProgress?.(HALF, WHOLE);
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    const screen = await sourceForm(onSubmit);

    await userEvent.upload(screen.getByLabelText("PDF file"), pdf(1));
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.element(screen.getByRole("button", { name: /Uploading 50%/ })).toBeVisible();
    await expect.element(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    finish();
    await expect.element(screen.getByRole("progressbar")).not.toBeInTheDocument();
  });

  it("should_word_the_upload_progress_with_the_given_template", async () => {
    const onSubmit = vi.fn<Submit>(async (_values, options) => {
      options?.onUploadProgress?.(HALF, WHOLE);
      await new Promise<void>(() => undefined);
    });
    const screen = await sourceForm(
      onSubmit,
      "Upload {percent}% — file transfer only. Processing shows in the list.",
    );

    await userEvent.upload(screen.getByLabelText("PDF file"), pdf(1));
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect
      .element(screen.getByText("Upload 50% — file transfer only. Processing shows in the list."))
      .toBeVisible();
    await expect.element(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });
});
