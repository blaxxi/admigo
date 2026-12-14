import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import { Fragment } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { TabStrip } from "@/shared/ui/blocks";
import { Tabs as StepTabs, TabsContent as StepPanel } from "@/shared/ui/shadcn";
import { sectionTitle } from "../model/form-sections";
import type { FormSection } from "../model/form-sections";
import type { FormSteps } from "../model/use-form-steps";
import type { FieldRenderer } from "./form-field-engine";

export interface FormBodyProps {
  readonly base: string;
  readonly fields: readonly FieldDef[];
  readonly sections: readonly FormSection[];
  readonly declared: boolean;
  readonly lone: boolean;
  readonly steps: FormSteps;
  readonly stepped: boolean;
  readonly label: string | undefined;
  readonly fieldLabel: (field: FieldDef) => string;
  readonly render: FieldRenderer;
}

interface SectionParts {
  readonly title: (section: FormSection) => string;
  readonly about: (section: FormSection) => ReactElement | null;
  readonly aboutId: (section: FormSection) => string | undefined;
  readonly echoes: (section: FormSection, field: FieldDef) => boolean;
  readonly divided: (index: number) => boolean;
}

function useSectionParts({
  base,
  lone,
  steps,
  fieldLabel,
}: Pick<FormBodyProps, "base" | "lone" | "steps" | "fieldLabel">): SectionParts {
  const { t } = useTranslation();
  const { locale } = useFormat();
  const title = (section: FormSection) =>
    sectionTitle(
      section,
      section.fields.map((field) => fieldLabel(field)),
      locale,
      (name) => t(($) => $.form.sections[name]),
      (count) => t(($) => $.form.sections.more, { count }),
    );
  const aboutId = (section: FormSection) =>
    section.description === undefined ? undefined : `${base}-${section.id}-about`;
  return {
    title,
    aboutId,
    about: (section) =>
      section.description === undefined ? null : (
        <p
          id={aboutId(section)}
          data-slot="form-section-description"
          className="text-xs text-text-secondary"
        >
          {section.description}
        </p>
      ),
    echoes: (section, field) =>
      !lone &&
      section.untitled !== true &&
      section.fields.length === 1 &&
      title(section).toLocaleLowerCase(locale) === fieldLabel(field).toLocaleLowerCase(locale),
    divided: (index) =>
      index > 0 &&
      !(steps.shown[index]?.untitled === true && steps.shown[index - 1]?.untitled === true),
  };
}

function Steps({
  steps,
  label,
  parts,
  render,
}: {
  readonly steps: FormSteps;
  readonly label: string | undefined;
  readonly parts: SectionParts;
  readonly render: FieldRenderer;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StepTabs
      value={steps.current}
      onValueChange={(next) => steps.select(String(next))}
      data-slot="form-steps"
      className="min-w-0 gap-0"
    >
      <TabStrip
        label={label ?? t(($) => $.form.steps)}
        items={steps.shown.map((section, index) => ({
          value: section.id,
          label: t(($) => $.form.step, { index: index + 1, title: parts.title(section) }),
        }))}
      />
      {steps.shown.map((section) => (
        <StepPanel
          key={section.id}
          value={section.id}
          keepMounted
          data-slot="form-fields"
          className="flex w-full min-w-0 flex-col gap-4 pt-4"
        >
          {parts.about(section)}
          {render.rows(section)}
        </StepPanel>
      ))}
    </StepTabs>
  );
}

function hasSteps({ stepped, steps }: Pick<FormBodyProps, "stepped" | "steps">): boolean {
  return stepped && steps.shown.length >= 2;
}

function GroupedSections({
  base,
  steps,
  parts,
  render,
}: {
  readonly base: string;
  readonly steps: FormSteps;
  readonly parts: SectionParts;
  readonly render: FieldRenderer;
}): ReactNode {
  return steps.shown.map((section, index) => {
    const className = cn(
      "flex flex-col gap-4",
      parts.divided(index) && "border-t border-border pt-4",
    );
    if (section.untitled === true)
      return (
        <div
          key={section.id}
          data-slot="form-section"
          aria-describedby={parts.aboutId(section)}
          className={className}
        >
          {parts.about(section)}
          {render.rows(section)}
        </div>
      );
    return (
      <section
        key={section.id}
        data-slot="form-section"
        aria-labelledby={`${base}-${section.id}`}
        aria-describedby={parts.aboutId(section)}
        className={className}
      >
        <div className="flex flex-col gap-1">
          <h3 id={`${base}-${section.id}`} className="text-sm font-semibold text-text-strong">
            {parts.title(section)}
          </h3>
          {parts.about(section)}
        </div>
        {render.rows(section, (field) => parts.echoes(section, field))}
      </section>
    );
  });
}

export function CompactFormBody(props: FormBodyProps): ReactElement {
  const parts = useSectionParts(props);
  const { base, fields, sections, declared, steps, label, render } = props;
  if (hasSteps(props)) return <Steps steps={steps} label={label} parts={parts} render={render} />;
  return (
    <div className="flex flex-col gap-4">
      {declared && steps.shown.length > 1 ? (
        <GroupedSections base={base} steps={steps} parts={parts} render={render} />
      ) : !declared ? (
        fields.map((field) => render.field(field))
      ) : (
        sections.map((section) => (
          <Fragment key={section.id}>
            {parts.about(section)}
            {render.rows(section)}
          </Fragment>
        ))
      )}
    </div>
  );
}

export function PageFormBody(props: FormBodyProps): ReactNode {
  const parts = useSectionParts(props);
  const { steps, label, lone, render } = props;
  if (hasSteps(props)) return <Steps steps={steps} label={label} parts={parts} render={render} />;
  return steps.shown.map((section, index) => (
    <section
      key={section.id}
      data-slot="form-section"
      aria-describedby={parts.aboutId(section)}
      className={cn(
        "grid gap-4 py-6 first-of-type:pt-0",
        parts.divided(index) ? "border-t border-border" : "pt-0",
        !lone && "min-[1024px]:grid-cols-[240px_minmax(0,1fr)] min-[1024px]:gap-8",
      )}
    >
      {lone || section.untitled === true ? null : (
        <header className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold text-text-strong">{parts.title(section)}</h2>
          {parts.about(section)}
        </header>
      )}
      <div
        data-slot="form-fields"
        className={cn(
          "flex w-full min-w-0 flex-col gap-4",
          section.untitled === true && !lone && "min-[1024px]:col-start-2",
        )}
      >
        {lone || section.untitled === true ? parts.about(section) : null}
        {render.rows(section, (field) => parts.echoes(section, field))}
      </div>
    </section>
  ));
}
