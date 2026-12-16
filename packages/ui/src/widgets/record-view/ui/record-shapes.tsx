import type { AdminResource, ResourceDef } from "@admigo/core";
import { Call02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import type { ReactElement, ReactNode } from "react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { uniq } from "es-toolkit/array";
import {
  AtBreak,
  galleryImages,
  isPhotoList,
  recordCovers,
  RecordMark,
  useRecordFace,
  useListedRelations,
  useRelationNames,
} from "@/entities/resource";
import type { DataShape } from "@/entities/resource";
import type { RecordShape } from "@/shared/config";
import { buttonVariants, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { subtitleParts } from "../model/layout";
import type { RecordLayout, SectionKind } from "../model/layout";
import { RecordActions } from "./record-actions";
import { Sections } from "./record-body";
import { Timeline } from "./record-timeline";
import { Facts, HeaderLine, TitleLine } from "./record-header";
import { KeyNumbers } from "./key-numbers";
import { RecordRail } from "./record-rail";
import { RecordTabs, useConfiguredTabs, useTabPanels } from "./record-tabs";
import { useRailPlan } from "../model/use-rail-plan";
import { useRelationCounts } from "../model/use-relation-counts";
import type { TabPanel } from "./record-tabs";
import type { RelatedMore } from "./record-view";
import { FallbackImage } from "@/shared/ui/media";
import { filledText } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;
type RelationDef = NonNullable<ResourceDef["relations"]>[number];

export type ShapeSlot = (relation: RelationDef, limit: number, more?: RelatedMore) => ReactNode;

export interface ShapeProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly layout: RecordLayout;
  readonly shape: DataShape;
  readonly title: string;
  readonly related: ShapeSlot | undefined;
  readonly threadOf: RelationDef | undefined;
  readonly header?: ReactNode;
  readonly siblings?: ReactNode;
}

const LIMIT = 8;
const PREVIEW = 5;
const LEAD = 10;
const OVERVIEW_PREVIEWS = 2;
const STRUCTURED: readonly SectionKind[] = ["items", "list", "object"];
const PROSE: readonly SectionKind[] = ["text"];
const MEDIA: readonly SectionKind[] = ["gallery"];
const OVERVIEW = "overview";

function usePlan(def: ResourceDef, layout: RecordLayout) {
  return useRailPlan(def, layout);
}

function Contact({
  href,
  icon,
  label,
}: {
  readonly href: string;
  readonly icon: IconSvgElement;
  readonly label: string;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <a
            href={href}
            aria-label={label}
            className={buttonVariants({ variant: "outline", size: "icon-sm" })}
          />
        }
      >
        <HugeiconsIcon icon={icon} strokeWidth={1.5} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function ProfileHeader({
  resource,
  id,
  record,
  title,
  email,
  phone,
  subtitle,
  children,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly title: string;
  readonly email: string | undefined;
  readonly phone: string | undefined;
  readonly subtitle: readonly string[];
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const face = useRecordFace();
  const { def } = resource;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-4">
        <RecordMark face={face(def, record)} size={48} heading />
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <h1 className="text-xl font-semibold text-balance wrap-break-word text-text-strong">
            <AtBreak text={title} />
          </h1>
          {subtitle.length === 0 ? null : (
            <p className="text-sm wrap-break-word text-text-secondary">
              <AtBreak text={subtitle.join(" · ")} />
            </p>
          )}
          <HeaderLine def={def} record={record} />
        </div>
        <div className="flex items-center gap-1.5">
          {email === undefined ? null : (
            <Contact
              href={`mailto:${email}`}
              icon={Mail01Icon}
              label={t(($) => $.views.directory.email, { name: title })}
            />
          )}
          {phone === undefined ? null : (
            <Contact
              href={`tel:${phone.replaceAll(/[^\d+]/g, "")}`}
              icon={Call02Icon}
              label={t(($) => $.views.directory.call, { name: title })}
            />
          )}
          <RecordActions resource={resource} id={id} title={title} record={record} />
        </div>
      </div>
      {children}
      <KeyNumbers resource={def.name} id={id} />
    </>
  );
}

export function ProfileLayout({
  resource,
  id,
  record,
  layout,
  shape,
  title,
  related,
  header,
}: ShapeProps): ReactElement {
  const { t } = useTranslation();
  const { def } = resource;
  const plan = usePlan(def, layout);
  const email = shape.email === undefined ? undefined : filledText(record[shape.email.name]);
  const phone = shape.phone === undefined ? undefined : filledText(record[shape.phone.name]);
  const relations = useListedRelations(def).filter((relation) => relation.kind === "hasMany");
  const subtitle = subtitleParts(title, [email, phone]);
  const names = useRelationNames(def);
  const configured = useConfiguredTabs(def).length > 0;
  const counts = useRelationCounts(
    resource,
    id,
    related === undefined || configured ? [] : relations,
  );
  const filled = counts.filter(
    ({ settled, count, relation }) => settled && (count !== 0 || relation.showEmpty === true),
  );
  const [lead] = filled;
  const tabbed = filled.filter((item) => item !== lead);
  const facts = (
    <Facts def={def} layout={{ ...layout, status: undefined, facts: plan.facts }} record={record} />
  );
  const rail = (
    <RecordRail
      resource={resource}
      layout={layout}
      plan={{
        ...plan,
        image: undefined,
        contact: plan.contact.filter((field) => field.type === "list"),
      }}
      record={record}
      variant="page"
    />
  );
  const sides = (pick: (name: string) => boolean) => (
    <Sections
      def={def}
      layout={layout}
      record={record}
      limit={LIMIT}
      kinds={[]}
      column="side"
      pick={pick}
    />
  );
  const configuredPanels = useTabPanels({
    resource,
    id,
    record,
    layout,
    title,
    related,
    lead: facts,
    side: rail,
  });
  const derived: readonly TabPanel[] = [
    {
      value: OVERVIEW,
      label: t(($) => $.record.overview),
      content: (
        <>
          <div data-panel data-main className="peer flex min-w-0 flex-col gap-5 empty:hidden">
            {facts}
            <Sections
              def={def}
              layout={layout}
              record={record}
              limit={LIMIT}
              kinds={PROSE}
              heading={title}
            />
            <Sections
              def={def}
              layout={layout}
              record={record}
              limit={LIMIT}
              kinds={[...STRUCTURED, ...MEDIA]}
            />
            {related === undefined || lead === undefined ? null : related(lead.relation, LEAD)}
            {related === undefined
              ? null
              : tabbed
                  .slice(0, OVERVIEW_PREVIEWS)
                  .map(({ relation }) => (
                    <Fragment key={relation.name}>{related(relation, PREVIEW)}</Fragment>
                  ))}
            <Timeline def={def} layout={layout} record={record} limit={LIMIT} />
          </div>
          <aside
            data-panel
            data-slot="record-rail-panel"
            className="flex min-w-0 flex-col gap-5 peer-empty:[&>[data-slot=record-rail]]:grid peer-empty:[&>[data-slot=record-rail]]:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] peer-empty:[&>[data-slot=record-rail]]:items-start peer-empty:[&>[data-slot=record-rail]]:gap-x-8"
          >
            {sides(() => true)}
            {rail}
          </aside>
        </>
      ),
    },
    ...(related === undefined
      ? []
      : tabbed.map(({ relation, count }) => ({
          value: relation.name,
          label: names.get(relation.name) ?? relation.name,
          ...(count === undefined ? {} : { count }),
          content: <div data-panel>{related(relation, LIMIT)}</div>,
        }))),
  ];
  return (
    <RecordTabs
      slot="record-profile"
      title={title}
      panels={configured ? configuredPanels : derived}
      header={
        <ProfileHeader
          resource={resource}
          id={id}
          record={record}
          title={title}
          email={email}
          phone={phone}
          subtitle={subtitle}
        >
          {header}
        </ProfileHeader>
      }
    />
  );
}

export function TicketLayout({
  resource,
  id,
  record,
  layout,
  title,
  related,
  threadOf,
  header,
  siblings,
}: ShapeProps): ReactElement {
  const { def } = resource;
  const plan = usePlan(def, layout);
  const others = useListedRelations(def).filter((relation) => relation !== threadOf);
  return (
    <article
      data-slot="record-ticket"
      className="grid min-h-0 flex-1 overflow-y-auto min-[1100px]:grid-cols-[minmax(0,1fr)_320px] min-[1100px]:overflow-hidden"
    >
      <div
        data-panel
        className="flex min-w-0 flex-col gap-6 p-(--gutter) min-[1100px]:overflow-y-auto"
      >
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <TitleLine
            resource={resource}
            layout={layout}
            record={record}
            variant="page"
            heading={title}
          />
          <RecordActions resource={resource} id={id} title={title} record={record} />
        </div>
        {header}
        <KeyNumbers resource={def.name} id={id} />
        <div className="flex flex-col gap-5 min-[1100px]:hidden">
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={LIMIT}
            kinds={[]}
            column="side"
          />
          <Facts
            def={def}
            layout={{ ...layout, status: undefined, facts: plan.facts }}
            record={record}
          />
          <RecordRail
            resource={resource}
            layout={layout}
            plan={plan}
            record={record}
            variant="page"
          />
        </div>
        <div className="flex max-w-3xl flex-col gap-5 empty:hidden">
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={LIMIT}
            kinds={PROSE}
            heading={title}
          />
        </div>
        <Sections
          def={def}
          layout={layout}
          record={record}
          limit={LIMIT}
          kinds={[...STRUCTURED, ...MEDIA]}
        />
        {threadOf === undefined || related === undefined ? null : (
          <div className="max-w-3xl">{related(threadOf, LIMIT)}</div>
        )}
        {related === undefined ? null : others.map((relation) => related(relation, LIMIT))}
        {siblings}
        <div className="flex flex-col gap-5 empty:hidden min-[1100px]:hidden">
          <Timeline def={def} layout={layout} record={record} limit={LIMIT} />
        </div>
      </div>
      <aside
        data-panel
        data-slot="record-rail-panel"
        className="flex flex-col gap-5 border-border p-(--gutter) max-[1099px]:hidden min-[1100px]:overflow-y-auto min-[1100px]:border-s"
      >
        <Sections
          def={def}
          layout={layout}
          record={record}
          limit={LIMIT}
          kinds={[]}
          column="side"
        />
        <Facts
          def={def}
          layout={{ ...layout, status: undefined, facts: plan.facts }}
          record={record}
        />
        <RecordRail
          resource={resource}
          layout={layout}
          plan={plan}
          record={record}
          variant="page"
        />
        <Timeline def={def} layout={layout} record={record} limit={LIMIT} />
      </aside>
    </article>
  );
}

function Hero({
  def,
  layout,
  record,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
}): ReactElement | null {
  const photos = layout.sections.find(
    (section) => section.kind === "gallery" && isPhotoList(section.field),
  )?.field;
  const listed = photos === undefined ? [] : galleryImages(photos, record[photos.name]).slice(0, 1);
  const [first, ...rest] = uniq([
    ...listed.map((image) => image.url),
    ...recordCovers(def, record),
  ]);
  if (first === undefined) return null;
  return (
    <FallbackImage
      src={first}
      alternates={rest}
      alt=""
      data-slot="record-hero"
      fallbackClassName="aspect-4/3 w-64"
      className="h-auto max-h-112 w-auto max-w-full self-start rounded-lg bg-fill-subtle shadow-edge dark:brightness-90"
    />
  );
}

export function DocumentLayout({
  resource,
  id,
  record,
  layout,
  title,
  related,
  header,
  siblings,
}: ShapeProps): ReactElement {
  const { def } = resource;
  const relations = useListedRelations(def);
  const plan = usePlan(def, layout);
  return (
    <article data-slot="record-document" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="grid gap-x-6 gap-y-4 border-b border-border p-(--gutter) min-[900px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] min-[900px]:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2 min-[900px]:col-start-2 min-[900px]:row-start-1">
          <TitleLine
            resource={resource}
            layout={layout}
            record={record}
            variant="page"
            heading={title}
          />
          <RecordActions resource={resource} id={id} title={title} record={record} />
        </div>
        <div className="flex min-w-0 flex-col gap-3 min-[900px]:col-start-1 min-[900px]:row-span-2 min-[900px]:row-start-1">
          <Hero def={def} layout={layout} record={record} />
          <Sections def={def} layout={layout} record={record} limit={LIMIT} kinds={MEDIA} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 min-[900px]:col-start-2">
          {header}
          <Facts
            def={def}
            layout={{ ...layout, status: undefined, facts: plan.facts }}
            record={record}
          />
          <div className="flex max-w-prose flex-col gap-5">
            <Sections
              def={def}
              layout={layout}
              record={record}
              limit={LIMIT}
              kinds={PROSE}
              heading={title}
            />
          </div>
          <RecordRail
            resource={resource}
            layout={layout}
            plan={{ ...plan, image: undefined }}
            record={record}
            variant="page"
          />
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={LIMIT}
            kinds={[]}
            column="side"
          />
        </div>
      </div>
      <div data-panel className="flex min-w-0 flex-col gap-6 p-(--gutter)">
        <Sections def={def} layout={layout} record={record} limit={LIMIT} kinds={STRUCTURED} />
        <Timeline def={def} layout={layout} record={record} limit={LIMIT} />
        {related === undefined ? null : relations.map((relation) => related(relation, LIMIT))}
        {siblings}
      </div>
    </article>
  );
}

export function AssetLayout({
  resource,
  id,
  record,
  layout,
  title,
  related,
  header,
}: ShapeProps): ReactElement {
  const { def } = resource;
  const relations = useListedRelations(def);
  const plan = usePlan(def, layout);
  return (
    <article data-slot="record-asset" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex min-w-0 flex-col gap-5 p-(--gutter)">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <TitleLine
            resource={resource}
            layout={layout}
            record={record}
            variant="page"
            heading={title}
          />
          <RecordActions resource={resource} id={id} title={title} record={record} />
        </div>
        <Facts
          def={def}
          layout={{ ...layout, status: undefined, facts: plan.facts }}
          record={record}
        />
      </div>
      {header}
      <div className="grid gap-6 p-(--gutter) min-[1100px]:grid-cols-[minmax(0,1fr)_320px]">
        <div data-panel className="flex min-w-0 flex-col gap-5 empty:hidden">
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={LIMIT}
            kinds={[...PROSE, ...STRUCTURED]}
          />
          {related === undefined ? null : relations.map((relation) => related(relation, LIMIT))}
        </div>
        <aside data-panel data-slot="record-rail-panel" className="flex min-w-0 flex-col gap-5">
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={LIMIT}
            kinds={[]}
            column="side"
          />
          <RecordRail
            resource={resource}
            layout={layout}
            plan={plan}
            record={record}
            variant="page"
          />
        </aside>
      </div>
    </article>
  );
}

export const SHAPED: Partial<Record<RecordShape, (props: ShapeProps) => ReactElement>> = {
  profile: ProfileLayout,
  ticket: TicketLayout,
  document: DocumentLayout,
  asset: AssetLayout,
};
