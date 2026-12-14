import type { AdminResource } from "@admigo/core";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { createContext, use, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useEditInDialog,
  useEditRecord,
  ActionFeedback,
  OutcomeSinkProvider,
  LifecycleSteps,
  PrimaryAction,
  RecordMenu,
} from "@/features/edit-record";
import {
  Denied,
  LinkAnchor,
  namedIcon,
  useLinkTarget,
  usePermissions,
  useTemplate,
} from "@/entities/resource";
import type { TemplateFill } from "@/entities/resource";
import { RefreshButton } from "@/features/auto-refresh";
import type { ActionFeedbackProps } from "@/features/edit-record";
import { recordSettings, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { RecordBarAction } from "@/shared/config";
import { Button, buttonVariants } from "@/shared/ui/shadcn";
import { useRuleRecord } from "../model/use-linked-paths";

type Row = Readonly<Record<string, unknown>>;

export interface RecordActionsProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly title: string;
  readonly record: Row;
  readonly placement?: "header" | "bar";
}

const BAR_BUTTONS = 3;
const TEXT_LINK = "text";

const BarContext = createContext(false);

export const RecordBarScope = BarContext;

export type ActionsPlacement = "before-links" | "after-links";

interface PageActions {
  readonly node: ReactNode;
  readonly afterLinks: boolean;
}

export const NO_PAGE_ACTIONS: PageActions = { node: null, afterLinks: false };

const PageActionsContext = createContext<PageActions>(NO_PAGE_ACTIONS);

export const RecordPageActions = PageActionsContext;

function RecordLinks({
  def,
  record,
}: {
  readonly def: AdminResource["def"];
  readonly record: Row;
}) {
  const resolve = useLinkTarget();
  return (def.links ?? []).flatMap((link) => {
    if (!(link.placement ?? ["record"]).includes("record")) return [];
    const target = resolve(link, record);
    const icon = namedIcon(link.icon);
    const variant = link.variant ?? TEXT_LINK;
    return target === undefined
      ? []
      : [
          <LinkAnchor
            key={link.label}
            target={target}
            slot="record-link"
            variant={variant}
            className={buttonVariants({
              variant: variant === "button" ? "outline" : "ghost",
              size: "sm",
            })}
          >
            {icon === undefined ? null : (
              <HugeiconsIcon icon={icon} strokeWidth={1.5} aria-hidden data-icon="inline-start" />
            )}
            {link.label}
          </LinkAnchor>,
        ];
  });
}

function barKeys(entries: readonly RecordBarAction[]): readonly string[] {
  return entries.map((entry) => (typeof entry === "string" ? entry : entry.action));
}

function ChosenButtons({
  resource,
  id,
  record,
  chosen,
  lead,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly chosen: readonly RecordBarAction[];
  readonly lead: string | undefined;
}): ReactElement {
  return (
    <>
      {chosen.map((entry) => {
        const key = typeof entry === "string" ? entry : entry.action;
        const shortLabel = typeof entry === "string" ? undefined : entry.shortLabel;
        const tone = typeof entry === "string" ? undefined : entry.tone;
        return (
          <PrimaryAction
            key={key}
            resource={resource}
            id={id}
            record={record}
            placement="detail"
            variant={key === lead ? "default" : "outline"}
            operation={key}
            {...(shortLabel === undefined ? {} : { shortLabel })}
            {...(tone === undefined ? {} : { tone })}
          />
        );
      })}
    </>
  );
}

function BarButtons({
  resource,
  id,
  record,
  chosen,
  primary,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly chosen: readonly RecordBarAction[] | undefined;
  readonly primary: string | undefined;
}): ReactElement {
  if (chosen === undefined)
    return (
      <>
        {Array.from({ length: BAR_BUTTONS }, (_, index) => BAR_BUTTONS - 1 - index).map((index) => (
          <PrimaryAction
            key={index}
            resource={resource}
            id={id}
            record={record}
            placement="detail"
            variant={index === 0 ? "default" : "outline"}
            index={index}
          />
        ))}
      </>
    );
  return (
    <ChosenButtons
      resource={resource}
      id={id}
      record={record}
      chosen={chosen}
      lead={primary ?? barKeys(chosen).at(-1)}
    />
  );
}

function actionRules(resource: AdminResource) {
  return resource.actions.flatMap((action) =>
    [action.visibleWhen, action.disabledWhen].flatMap((rule) => (rule === undefined ? [] : [rule])),
  );
}

export function RecordActions({
  resource,
  id,
  title,
  record: own,
  placement = "header",
}: RecordActionsProps): ReactElement | null {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const barred = use(BarContext);
  const extra = use(PageActionsContext);
  const { records } = useSettings();
  const { def } = resource;
  const record = useRuleRecord(def, own, actionRules(resource));
  const { update } = usePermissions(resource);
  const openEdit = useEditRecord();
  const inDialog = useEditInDialog(def.name);
  const bar = placement === "bar";
  const configured = recordSettings(records, def.name);
  const settings = bar ? configured.actionBar : configured.headerActions;
  const chosen = settings?.actions;
  if (placement === "header" && barred)
    return (def.links ?? []).length === 0 && extra.node === null ? null : (
      <div
        data-slot="record-links"
        className="flex shrink-0 flex-wrap items-center gap-(--gap-controls)"
      >
        {extra.afterLinks ? null : extra.node}
        <RecordLinks def={def} record={record} />
        {extra.afterLinks ? extra.node : null}
      </div>
    );
  return (
    <div
      data-slot="record-actions"
      className="flex shrink-0 flex-wrap items-center gap-(--gap-controls)"
    >
      {def.refresh === undefined ? null : <RefreshButton resource={def.name} rows={[record]} />}
      {bar || extra.afterLinks ? null : extra.node}
      {bar ? null : <RecordLinks def={def} record={record} />}
      {bar || !extra.afterLinks ? null : extra.node}
      <LifecycleSteps resource={resource} id={id} record={record} />
      {bar ? null : chosen === undefined ? (
        <PrimaryAction
          resource={resource}
          id={id}
          record={record}
          placement="detail"
          variant="outline"
        />
      ) : (
        <ChosenButtons
          resource={resource}
          id={id}
          record={record}
          chosen={chosen}
          lead={settings?.primary}
        />
      )}
      {def.operations.update && !update.allowed ? (
        <Denied reason={update.reason}>
          <Button variant="outline" size="sm" disabled>
            {t(($) => $.record.edit)}
          </Button>
        </Denied>
      ) : def.operations.update && inDialog ? (
        <Button
          variant="outline"
          size="sm"
          aria-keyshortcuts="E"
          aria-haspopup="dialog"
          onClick={() => openEdit(def.name, id)}
        >
          {t(($) => $.record.edit)}
        </Button>
      ) : def.operations.update ? (
        <Link
          to={ROUTE_PATHS.edit}
          params={{ resource: def.name, id }}
          aria-keyshortcuts="E"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {t(($) => $.record.edit)}
        </Link>
      ) : null}
      <RecordMenu
        resource={resource}
        id={id}
        title={title}
        record={record}
        placement="detail"
        skip={bar ? BAR_BUTTONS : 1}
        {...(chosen === undefined ? {} : { omit: barKeys(chosen) })}
        {...(settings?.menu === undefined ? {} : { groups: settings.menu })}
        {...(settings?.copyItems === false ? { copyItems: false } : {})}
        onDeleted={() => void navigate({ to: ROUTE_PATHS.list, params: { resource: def.name } })}
      />
      {bar ? (
        <BarButtons
          resource={resource}
          id={id}
          record={record}
          chosen={chosen}
          primary={settings?.primary}
        />
      ) : null}
    </div>
  );
}

function statusOf(
  status: string | ((record: Row) => ReactNode) | undefined,
  record: Row,
  fill: TemplateFill,
  def: AdminResource["def"],
) {
  if (status === undefined) return undefined;
  return typeof status === "string" ? fill(status, record, { def }) : status(record);
}

export function RecordActionBar({
  resource,
  id,
  title,
  record,
}: Omit<RecordActionsProps, "placement">): ReactElement | null {
  const { t } = useTranslation();
  const { records } = useSettings();
  const fill = useTemplate();
  const settings = recordSettings(records, resource.def.name).actionBar;
  const [failure, setFailure] = useState<ActionFeedbackProps["feedback"]>(undefined);
  if (settings === undefined) return null;
  const status = statusOf(settings.status, record, fill, resource.def);
  const actions = (
    <RecordActions resource={resource} id={id} title={title} record={record} placement="bar" />
  );
  return (
    <section
      aria-label={t(($) => $.record.actionBar)}
      data-slot="record-action-bar"
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-background px-(--gutter) py-2.5"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p
          data-slot="action-bar-status"
          className="min-w-0 text-sm text-text-secondary text-pretty"
        >
          {status}
        </p>
        <ActionFeedback feedback={failure} />
      </div>
      {settings.feedback === "bar" ? (
        <OutcomeSinkProvider sink={{ report: setFailure }}>{actions}</OutcomeSinkProvider>
      ) : (
        actions
      )}
    </section>
  );
}
