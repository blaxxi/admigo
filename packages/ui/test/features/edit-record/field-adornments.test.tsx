import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { FormField } from "../../../src";
import type { FieldShape } from "../../../src";
import { createTestAdmin } from "../../factories";
import { emptyLists, renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const TOLERANCE = 1;
const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

const CODE: FieldShape = {
  type: "string",
  label: "Code",
  generate: { length: 8 },
  constraints: { maxLength: 32 },
};
const PRICE: FieldShape = {
  type: "money",
  label: "Rush price",
  nullable: true,
  emptyText: "retail",
  money: { scale: "minor", currency: "EUR" },
};
const EMAIL: FieldShape = { type: "email", label: "Email" };
const DUE: FieldShape = { type: "date", label: "Due" };

function Form({ children }: { readonly children: ReactNode }) {
  const form = useForm({ defaultValues: { code: "AB23", price: null, email: "", due: null } });
  return <FormProvider {...form}>{children}</FormProvider>;
}

function onPage(viewport: { readonly width: number; readonly height: number }) {
  return renderShell("/fields", {
    admin: createTestAdmin(emptyLists()),
    viewport,
    pages: [
      {
        path: "/fields",
        element: (
          <Form>
            <FormField name="code" field={CODE} />
            <FormField name="price" field={PRICE} />
            <FormField name="email" field={EMAIL} />
            <FormField name="due" field={DUE} />
          </Form>
        ),
      },
    ],
  });
}

function shellOf(label: string): HTMLElement {
  const input = [...document.querySelectorAll<HTMLInputElement>("input")].find(
    (candidate) => candidate.labels?.[0]?.textContent?.startsWith(label) === true,
  );
  const shell = input?.closest<HTMLElement>('[data-slot="field-shell"]');
  if (shell === null || shell === undefined) throw new Error(`no field shell for ${label}`);
  return shell;
}

function inner(shell: HTMLElement): { readonly left: number; readonly right: number } {
  const box = shell.getBoundingClientRect();
  const style = getComputedStyle(shell);
  return {
    left: box.left + Number.parseFloat(style.borderLeftWidth),
    right: box.right - Number.parseFloat(style.borderRightWidth),
  };
}

function textStart(input: HTMLInputElement): number {
  const style = getComputedStyle(input);
  return (
    input.getBoundingClientRect().left +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.paddingLeft)
  );
}

function textEnd(input: HTMLInputElement): number {
  const style = getComputedStyle(input);
  return (
    input.getBoundingClientRect().right -
    Number.parseFloat(style.borderRightWidth) -
    Number.parseFloat(style.paddingRight)
  );
}

function prefixStart(shell: HTMLElement): number {
  const mark = shell.querySelector<HTMLElement>('[data-slot="field-prefix"]');
  const svg = mark?.querySelector("svg");
  const target = svg ?? mark;
  if (target === null || target === undefined) throw new Error("no prefix");
  if (svg !== null && svg !== undefined) return svg.getBoundingClientRect().left;
  const range = document.createRange();
  range.selectNodeContents(target);
  return range.getBoundingClientRect().left;
}

function insetsMatch(): void {
  const code = shellOf("Code");
  const codeBox = inner(code);
  const icon = code.querySelector("button svg");
  expect(icon).not.toBeNull();
  const codeLeading = textStart(code.querySelector("input")!) - codeBox.left;
  const codeTrailing = codeBox.right - icon!.getBoundingClientRect().right;
  expect(Math.abs(codeLeading - codeTrailing)).toBeLessThanOrEqual(TOLERANCE);

  const price = shellOf("Rush price");
  const priceBox = inner(price);
  const priceLeading = prefixStart(price) - priceBox.left;
  const priceTrailing = priceBox.right - textEnd(price.querySelector("input")!);
  expect(Math.abs(priceLeading - priceTrailing)).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(priceLeading - codeLeading)).toBeLessThanOrEqual(TOLERANCE);

  const due = shellOf("Due");
  const dueTrailing = inner(due).right - due.querySelector("svg")!.getBoundingClientRect().right;
  expect(Math.abs(dueTrailing - codeLeading)).toBeLessThanOrEqual(TOLERANCE);

  const email = shellOf("Email");
  expect(Math.abs(prefixStart(email) - inner(email).left - codeLeading)).toBeLessThanOrEqual(
    TOLERANCE,
  );
}

describe("field adornments", () => {
  it("should_inset_adornments_like_the_text_padding", async () => {
    const { screen } = await onPage(DESKTOP);
    await expect.element(screen.getByRole("button", { name: "Generate" })).toBeVisible();

    insetsMatch();
  });

  it("should_keep_the_insets_on_a_phone", async () => {
    const { screen } = await onPage(PHONE);
    await expect.element(screen.getByRole("button", { name: "Generate" })).toBeVisible();

    insetsMatch();
  });

  it("should_draw_one_focus_ring", async () => {
    const { screen } = await onPage(DESKTOP);
    const code = screen.getByRole("textbox", { name: "Code" });
    await code.click();

    const style = getComputedStyle(shellOf("Code"));
    const width = Number.parseFloat(style.borderTopWidth);
    const hiddenBorder = width === 0 || style.borderTopColor === "rgba(0, 0, 0, 0)";
    const coversBorder = Number.parseFloat(style.outlineOffset) <= -width;
    expect(style.outlineStyle).not.toBe("none");
    expect(hiddenBorder || coversBorder).toBe(true);
  });

  it("should_leave_the_type_icon_out_when_asked", async () => {
    const url: FieldShape = { type: "url", label: "Source link" };
    const { screen } = await renderShell("/fields", {
      admin: createTestAdmin(emptyLists()),
      pages: [
        {
          path: "/fields",
          element: (
            <Form>
              <FormField name="email" field={EMAIL} />
              <FormField name="link" field={url} icon={false} />
            </Form>
          ),
        },
      ],
    });
    await expect.element(screen.getByLabelText("Source link")).toBeVisible();

    expect(shellOf("Email").querySelector('[data-slot="field-prefix"]')).not.toBeNull();
    expect(shellOf("Source link").querySelector('[data-slot="field-prefix"]')).toBeNull();
  });
});
