import type { ReactElement, ReactNode } from "react";
import { FormProvider } from "react-hook-form";
import type { UseFormReturn } from "react-hook-form";
import { FORM_ROW, RowScope, useRowLines } from "@/shared/ui/blocks";
import type { Branches } from "../model/form-branches";
import { FormScope } from "../model/form-scope";
import type { Submission } from "../model/use-form-submit";
import type { FormLayout } from "./form-field-engine";
import { PageForm } from "./form-page";
import type { PageFormProps } from "./form-page";

type Values = Record<string, unknown>;

export interface FormShellProps {
  readonly layout: FormLayout;
  readonly methods: UseFormReturn<Values, Branches>;
  readonly siblings: Readonly<Values>;
  readonly label: string | undefined;
  readonly submission: Submission;
  readonly preselects: ReactNode;
  readonly feedback: ReactElement | null;
  readonly notices: ReactElement | null;
  readonly body: ReactNode;
  readonly inline: ReactNode;
  readonly consent: ReactNode;
  readonly buttons: ReactElement;
  readonly page: Omit<PageFormProps, "preselects" | "feedback" | "notices" | "body" | "buttons">;
}

type Parts = Omit<FormShellProps, "methods" | "siblings">;

function SheetForm({ label, submission, preselects, feedback, notices, body, buttons }: Parts) {
  return (
    <form
      noValidate
      aria-label={label}
      onKeyDown={submission.onKeyDown}
      onSubmit={submission.onSubmit}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div data-panel className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {feedback}
        {preselects}
        {notices}
        {body}
      </div>
      <footer
        data-slot="form-footer"
        className="flex h-14 shrink-0 items-center gap-2 border-t border-border px-4"
      >
        {buttons}
      </footer>
    </form>
  );
}

function CellsForm({ label, submission, preselects, feedback, notices, inline, buttons }: Parts) {
  return (
    <form
      noValidate
      aria-label={label}
      onKeyDown={submission.onKeyDown}
      onSubmit={submission.onSubmit}
      data-slot="form-cells"
      className="col-span-full grid grid-cols-subgrid items-center gap-y-2"
    >
      {preselects}
      {feedback === null ? null : <div className="col-span-full">{feedback}</div>}
      {notices === null ? null : <div className="col-span-full">{notices}</div>}
      {inline}
      <div className="flex items-center justify-end gap-2">{buttons}</div>
    </form>
  );
}

function RowForm({ label, submission, preselects, feedback, notices, inline, buttons }: Parts) {
  const lines = useRowLines();
  return (
    <form
      ref={lines}
      noValidate
      aria-label={label}
      onKeyDown={submission.onKeyDown}
      onSubmit={submission.onSubmit}
      data-slot="form-row"
      className={FORM_ROW}
    >
      {preselects}
      {feedback === null ? null : (
        <div data-row-span="full" className="basis-full">
          {feedback}
        </div>
      )}
      {notices === null ? null : (
        <div data-row-span="full" className="basis-full">
          {notices}
        </div>
      )}
      <RowScope>{inline}</RowScope>
      <div className="ms-auto flex shrink-0 items-center gap-2">{buttons}</div>
    </form>
  );
}

function DialogForm({
  label,
  submission,
  preselects,
  feedback,
  notices,
  body,
  consent,
  buttons,
}: Parts) {
  return (
    <form
      noValidate
      aria-label={label}
      onKeyDown={submission.onKeyDown}
      onSubmit={submission.onSubmit}
      className="flex min-h-0 flex-1 flex-col gap-4"
    >
      {preselects}
      {feedback}
      {notices}
      {body}
      {consent}
      <div data-slot="form-actions" className="mt-auto flex items-center gap-2 pt-2">
        {buttons}
      </div>
    </form>
  );
}

function PageShell({
  label,
  submission,
  preselects,
  feedback,
  notices,
  body,
  buttons,
  page,
}: Parts) {
  return (
    <form
      noValidate
      aria-label={label}
      onKeyDown={submission.onKeyDown}
      onSubmit={submission.onSubmit}
      className="@container/form flex min-h-0 flex-1 flex-col"
    >
      <PageForm
        {...page}
        preselects={preselects}
        feedback={feedback}
        notices={notices}
        body={body}
        buttons={buttons}
      />
    </form>
  );
}

const SHELLS: Readonly<Record<FormLayout, (parts: Parts) => ReactElement>> = {
  page: PageShell,
  sheet: SheetForm,
  cells: CellsForm,
  row: RowForm,
  dialog: DialogForm,
};

export function FormShell({ methods, siblings, ...parts }: FormShellProps): ReactElement {
  const Shell = SHELLS[parts.layout];
  return (
    <FormProvider {...methods}>
      <FormScope value={siblings}>
        <Shell {...parts} />
      </FormScope>
    </FormProvider>
  );
}
