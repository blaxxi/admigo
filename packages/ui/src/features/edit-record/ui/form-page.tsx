import { useBlocker } from "@tanstack/react-router";
import { useDeferredValue } from "react";
import type { ReactElement, ReactNode } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/shadcn";

type Values = Record<string, unknown>;

export interface FormPreviewSlot {
  readonly title: string;
  readonly render: (values: Readonly<Values>) => ReactNode;
}

export interface ExtraSection {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly content: ReactNode;
}

export interface PageFormProps {
  readonly guard: boolean;
  readonly preselects: ReactNode;
  readonly description: string | undefined;
  readonly feedback: ReactElement | null;
  readonly notices: ReactElement | null;
  readonly body: ReactNode;
  readonly preview: FormPreviewSlot | undefined;
  readonly extraSections: readonly ExtraSection[];
  readonly aside: ((values: Readonly<Values>) => ReactNode) | undefined;
  readonly buttons: ReactElement;
}

function useDeferredValues(): Readonly<Values> {
  const { control } = useFormContext<Values>();
  const watched = useWatch({ control });
  return useDeferredValue(watched);
}

function LivePreview({ preview }: { readonly preview: FormPreviewSlot }): ReactElement | null {
  const { formState } = useFormContext<Values>();
  const values = useDeferredValues();
  if (Object.keys(formState.errors).length > 0) return null;
  const content = preview.render(values);
  if (content === null || content === undefined) return null;
  return (
    <section
      data-slot="form-preview"
      aria-live="polite"
      className="grid gap-4 border-t border-border py-6 min-[1024px]:grid-cols-[240px_minmax(0,1fr)] min-[1024px]:gap-8"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-text-strong">{preview.title}</h2>
      </header>
      <div className="min-w-0">{content}</div>
    </section>
  );
}

function FormAside({
  aside,
}: {
  readonly aside: (values: Readonly<Values>) => ReactNode;
}): ReactElement | null {
  const values = useDeferredValues();
  const content = aside(values);
  if (content === null || content === undefined) return null;
  return (
    <aside
      data-slot="form-aside"
      className="w-full min-w-0 border-t border-border min-[1100px]:w-85 min-[1100px]:shrink-0 min-[1100px]:border-s min-[1100px]:border-t-0"
    >
      <div className="flex min-w-0 flex-col gap-4 p-6 min-[1100px]:sticky min-[1100px]:top-0">
        {content}
      </div>
    </aside>
  );
}

function UnsavedGuard({ dirty }: { readonly dirty: boolean }): ReactElement | null {
  const { t } = useTranslation();
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    withResolver: true,
    enableBeforeUnload: dirty,
  });
  if (blocker.status !== "blocked") return null;
  return (
    <AlertDialog open onOpenChange={(open) => (open ? undefined : blocker.reset())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(($) => $.form.unsaved.title)}</AlertDialogTitle>
          <AlertDialogDescription>{t(($) => $.form.unsaved.body)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.reset()}>
            {t(($) => $.form.unsaved.stay)}
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => blocker.proceed()}>
            {t(($) => $.form.unsaved.leave)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PageForm({
  guard,
  preselects,
  description,
  feedback,
  notices,
  body,
  preview,
  extraSections,
  aside,
  buttons,
}: PageFormProps): ReactElement {
  return (
    <>
      <UnsavedGuard dirty={guard} />
      {preselects}
      <div data-slot="form-scroll" className="flex min-h-0 flex-1 scroll-py-6 overflow-y-auto">
        <div className="flex min-h-full w-full flex-col min-[1100px]:flex-row">
          <div data-panel className="flex w-full min-w-0 flex-1 flex-col px-6 pt-6 pb-8">
            {description === undefined ? null : (
              <p data-slot="form-description" className="mb-6 text-sm text-text-secondary">
                {description}
              </p>
            )}
            {feedback === null ? null : <div className="mb-6">{feedback}</div>}
            {notices === null ? null : <div className="mb-6">{notices}</div>}
            {body}
            {preview === undefined ? null : <LivePreview preview={preview} />}
            {extraSections.map((section) => (
              <section
                key={section.id}
                data-slot="form-section"
                className="grid gap-4 border-t border-border py-6 first-of-type:border-t-0 first-of-type:pt-0 min-[1024px]:grid-cols-[240px_minmax(0,1fr)] min-[1024px]:gap-8"
              >
                <header className="flex flex-col gap-1">
                  <h2 className="text-sm font-semibold text-text-strong">{section.title}</h2>
                  <p className="text-xs text-text-secondary">{section.description}</p>
                </header>
                <div className="min-w-0">{section.content}</div>
              </section>
            ))}
          </div>
          {aside === undefined ? null : <FormAside aside={aside} />}
        </div>
      </div>
      <footer
        data-slot="form-footer"
        className="flex h-14 shrink-0 items-stretch border-t border-border bg-background"
      >
        <div className="flex w-full min-w-0 flex-1 items-center gap-2 px-6">{buttons}</div>
      </footer>
    </>
  );
}
