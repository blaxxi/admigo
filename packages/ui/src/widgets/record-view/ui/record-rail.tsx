import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  recordQuery,
  aggregateQuery,
  AncestorPath,
  Cell,
  DetailValue,
  ListItem,
  useListSummaries,
  cellKind,
  listedFields,
  RecordMark,
  RelationCell,
  recordCovers,
  recordFace,
  unionParts,
  unionVariant,
  useAncestors,
  useIdName,
  useRecordName,
  useMoneyText,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { leadMoney } from "../model/layout";
import type { RailPlan, RecordLayout } from "../model/layout";
import { Details } from "./record-details";
import { FactValue, Section } from "./record-header";
import { relatedTarget } from "../model/related-target";
import { KeyedTarget } from "./related-target";
import type { RecordVariant } from "./record-header";
import { FallbackImage } from "@/shared/ui/media";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

const NATIVE = "native";
const CONTACT: ReadonlySet<string> = new Set(["email", "phone", "url"]);

function ContactItems({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const items = useListSummaries(field, value);
  if (items.length === 0) return null;
  return (
    <ul data-slot="contact-items" className="flex min-w-0 flex-col">
      {items.map(({ key, summary }) => (
        <li key={key} className="flex min-h-7 min-w-0 items-center">
          <ListItem def={def} field={field} summary={summary} detailed />
        </li>
      ))}
    </ul>
  );
}

export function RailRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot="detail-row"
      className="group/cell grid min-h-7 grid-cols-[112px_minmax(0,1fr)] items-start gap-2"
    >
      <dt className="truncate text-xs/7 text-text-secondary">{label}</dt>
      <dd className="flex min-h-7 min-w-0 items-center text-sm text-text">
        <DetailValue value>{children}</DetailValue>
      </dd>
    </div>
  );
}

interface Stats {
  readonly count: number | undefined;
  readonly sum: number | undefined;
}

function useStats(resource: AdminResource, key: string, id: Id | undefined, wanted = true): Stats {
  const field = resource.def.fields.find((candidate) => candidate.name === key);
  const money = leadMoney(resource.def);
  const enabled =
    wanted &&
    resource.capabilities().aggregate === NATIVE &&
    field?.filterOps?.includes("eq") === true &&
    id !== undefined;
  const filters = [{ field: key, op: "eq" as const, value: id ?? "" }];
  const count = useQuery({
    ...aggregateQuery(resource, { metric: { fn: "count" }, filters }),
    enabled,
    retry: false,
  });
  const sum = useQuery({
    ...aggregateQuery(resource, { metric: { fn: "sum", field: money?.name ?? "" }, filters }),
    enabled: enabled && money !== undefined,
    retry: false,
  });
  return { count: count.data?.[0]?.value, sum: sum.data?.[0]?.value };
}

function StatRows({
  resource,
  stats,
}: {
  readonly resource: AdminResource;
  readonly stats: Stats;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const moneyText = useMoneyText();
  const money = leadMoney(resource.def);
  if (stats.count === undefined) return null;
  const { count, sum } = stats;
  return (
    <>
      <RailRow label={label.resource(resource.def)}>
        <span className="tabular-nums">{format.number(count)}</span>
      </RailRow>
      {sum === undefined ? null : (
        <RailRow label={t(($) => $.record.lifetime)}>
          <span className="font-medium text-text-strong tabular-nums">{moneyText(money, sum)}</span>
        </RailRow>
      )}
      {sum === undefined || count === 0 ? null : (
        <RailRow label={t(($) => $.record.average)}>
          <span className="tabular-nums">{moneyText(money, sum / count)}</span>
        </RailRow>
      )}
    </>
  );
}

function RelationCard({
  resource,
  field,
  record,
  variant,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly record: Row;
  readonly variant: RecordVariant;
}): ReactElement | null {
  const admin = useAdmin();
  const found = relatedTarget(admin, resource.def, field, record);
  if (found === undefined) return null;
  return (
    <KeyedTarget found={found}>
      {(id) => (
        <RelationBody
          resource={resource}
          field={field}
          record={record}
          target={found.target}
          id={id}
          value={found.value}
          relationKey={found.key}
          variant={variant}
        />
      )}
    </KeyedTarget>
  );
}

function RelationBody({
  resource,
  field,
  record,
  target,
  id,
  value,
  relationKey,
  variant,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly record: Row;
  readonly target: AdminResource;
  readonly id: Id;
  readonly value: Id;
  readonly relationKey: string;
  readonly variant: RecordVariant;
}): ReactElement {
  const label = useLabel();
  const { statuses } = useSettings();
  const query = useQuery({ ...recordQuery(target, id), enabled: target.def.operations.get });
  const embedded = record[field.name];
  const row: Row = isRecord(query.data) ? query.data : isRecord(embedded) ? embedded : {};
  const face = recordFace(target.def, { [target.def.idField]: id, ...row });
  const ancestors = useAncestors(target, id);
  const named = useRecordName(target.def, { [target.def.idField]: id, ...row });
  const idName = useIdName();
  const reachable = listedFields(target.def).filter((candidate) =>
    CONTACT.has(cellKind(target.def, candidate, statuses)),
  );
  const stats = useStats(resource, relationKey, value, variant === "page" && reachable.length > 0);
  const contact = reachable.filter((candidate) => !isEmptyValue(row[candidate.name]));
  if (reachable.length === 0) {
    const value = Object.keys(row).length === 0 ? id : { [target.def.idField]: id, ...row };
    const chip = <RelationCell resource={target} value={value} />;
    return (
      <Section title={label.field(resource.def, field, SURFACE)}>
        <div data-slot="relation-card" className="flex min-h-7 min-w-0 items-center">
          {target.def.operations.get ? (
            <Link
              to={ROUTE_PATHS.record}
              params={{ resource: target.def.name, id: String(id) }}
              className="flex min-w-0 rounded-sm outline-none focus-visible:focus-ring"
            >
              {chip}
            </Link>
          ) : (
            chip
          )}
        </div>
      </Section>
    );
  }
  const name = named ?? idName(target.def, id);
  const heading = (
    <span className="flex min-w-0 flex-col">
      <AncestorPath names={ancestors.map((node) => node.label)} tight={false} />
      <span className="truncate text-sm font-medium text-text-strong">{name}</span>
    </span>
  );
  return (
    <Section title={label.field(resource.def, field, SURFACE)}>
      <div data-slot="relation-card" className="flex flex-col gap-1">
        {target.def.operations.get ? (
          <Link
            to={ROUTE_PATHS.record}
            params={{ resource: target.def.name, id: String(id) }}
            className="-mx-1.5 flex min-h-10 min-w-0 items-center gap-2 rounded-md px-1.5 outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-ring"
          >
            <RecordMark face={{ ...face, title: name }} size={32} />
            {heading}
          </Link>
        ) : (
          <span className="flex min-h-10 min-w-0 items-center gap-2">
            <RecordMark face={{ ...face, title: name }} size={32} />
            {heading}
          </span>
        )}
        {contact.length === 0 && stats.count === undefined ? null : (
          <dl className="flex flex-col">
            {contact.map((candidate) => (
              <RailRow key={candidate.name} label={label.field(target.def, candidate, SURFACE)}>
                <Cell def={target.def} field={candidate} record={row} />
              </RailRow>
            ))}
            <StatRows resource={resource} stats={stats} />
          </dl>
        )}
      </div>
    </Section>
  );
}

function UnionSection({
  def,
  field,
  record,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const value = record[field.name];
  const union = field.union;
  if (union === undefined || !isRecord(value)) return null;
  const variant = unionVariant(union, value);
  const summary = unionParts(union, value);
  const shown = new Set([summary.lead?.name, ...summary.texts.map((part) => part.key)]);
  const parts = (variant?.fields ?? []).filter(
    (part) => !shown.has(part.name) && !isEmptyValue(value[part.name]),
  );
  return (
    <Section title={label.field(def, field, SURFACE)}>
      <dl className="flex flex-col">
        <RailRow label={t(($) => $.record.method)}>
          <span className="flex min-w-0 items-center gap-1.5">
            {summary.lead === undefined ? null : <span>{variant?.label}</span>}
            <Cell def={def} field={field} record={record} />
          </span>
        </RailRow>
        {parts.map((part) => (
          <RailRow key={part.name} label={part.label}>
            <Cell def={def} field={part} record={value} />
          </RailRow>
        ))}
      </dl>
    </Section>
  );
}

export function RecordRail({
  resource,
  layout,
  plan,
  record,
  variant,
}: {
  readonly resource: AdminResource;
  readonly layout: RecordLayout;
  readonly plan: RailPlan;
  readonly record: Row;
  readonly variant: RecordVariant;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const [image, ...alternates] = plan.image === undefined ? [] : recordCovers(def, record);
  const contact = plan.contact.filter((field) => !isEmptyValue(record[field.name]));
  const filledMeta = plan.meta.filter((field) => !isEmptyValue(record[field.name]));
  const meta = filledMeta.every((field) => field.name === def.idField) ? [] : filledMeta;
  return (
    <div data-slot="record-rail" className="flex flex-col gap-5">
      {image === undefined ? null : (
        <FallbackImage
          src={image}
          alternates={alternates}
          alt=""
          data-slot="record-image"
          className="aspect-5/4 w-full rounded-md bg-fill-subtle object-contain shadow-edge dark:brightness-90"
        />
      )}
      {plan.relations.map((field) => (
        <RelationCard
          key={field.name}
          resource={resource}
          field={field}
          record={record}
          variant={variant}
        />
      ))}
      {contact.length === 0 ? null : (
        <Section title={t(($) => $.record.contact)}>
          <dl className="flex flex-col">
            {contact.map((field) => (
              <RailRow key={field.name} label={label.field(def, field, SURFACE)}>
                {field.type === "list" ? (
                  <ContactItems def={def} field={field} value={record[field.name]} />
                ) : (
                  <Cell def={def} field={field} record={record} />
                )}
              </RailRow>
            ))}
          </dl>
        </Section>
      )}
      {plan.unions.map((field) => (
        <UnionSection key={field.name} def={def} field={field} record={record} />
      ))}
      <Details def={def} layout={layout} fields={plan.details} record={record} />
      {meta.length === 0 ? null : (
        <Section title={t(($) => $.record.metadata)}>
          <dl className="flex flex-col">
            {meta.map((field) => (
              <RailRow key={field.name} label={label.field(def, field, SURFACE)}>
                <FactValue def={def} field={field} record={record} />
              </RailRow>
            ))}
          </dl>
        </Section>
      )}
    </div>
  );
}
