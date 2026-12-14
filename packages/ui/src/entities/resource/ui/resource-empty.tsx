import type { Query, ResourceDef } from "@admigo/core";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLabel } from "@/shared/i18n";
import { Button } from "@/shared/ui/shadcn";
import { EmptyState } from "@/shared/ui/states";
import { emptyCopy } from "../model/empty-copy";
import { ResourceIcon } from "./resource-icon";

export interface ResourceEmptyProps {
  readonly def: ResourceDef;
  readonly query?: Query;
  readonly onClear?: () => void;
  readonly onCreate?: () => void;
  readonly onFirstPage?: () => void;
  readonly empty?: ResourceDef["empty"];
  readonly className?: string;
}

export function ResourceEmpty({
  def,
  query,
  onClear,
  onCreate,
  onFirstPage,
  empty,
  className,
}: ResourceEmptyProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  if (onFirstPage !== undefined && query?.page.kind === "offset" && query.page.page > 1)
    return (
      <EmptyState
        icon={<ResourceIcon def={def} />}
        title={t(($) => $.list.pastEnd, { resource: label.resourceInline(def) })}
        action={
          <Button variant="outline" size="sm" onClick={onFirstPage}>
            {t(($) => $.list.firstPage)}
          </Button>
        }
        {...(className === undefined ? {} : { className })}
      />
    );
  const copy = emptyCopy(empty === undefined ? def : { ...def, empty }, query);
  const resource = label.resourceInline(def);
  const action: ReactNode = copy.narrowed ? (
    onClear === undefined ? undefined : (
      <Button variant="outline" size="sm" onClick={onClear}>
        {t(($) => $.states.filtered.action)}
      </Button>
    )
  ) : onCreate === undefined ? undefined : (
    <Button size="sm" onClick={onCreate}>
      {t(($) => $.states.empty.action)}
    </Button>
  );
  return (
    <EmptyState
      icon={<ResourceIcon def={def} />}
      title={
        copy.title ??
        (copy.narrowed
          ? t(($) => $.list.noMatches, { resource })
          : t(($) => $.list.nothingYet, { resource }))
      }
      {...(copy.description === undefined ? {} : { description: copy.description })}
      action={action}
      {...(className === undefined ? {} : { className })}
    />
  );
}
