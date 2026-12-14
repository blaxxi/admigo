import type { AdminResource, ResourceDef } from "@admigo/core";
import type { ReactElement } from "react";
import {
  useRelationParents,
  messagePlan,
  useRelationNames,
  CellSurfaceScope,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { RelatedSection } from "./related-section";
import { useSettings } from "@/shared/config";
import type { ThreadSettings } from "@/shared/config";
import { feedPlan } from "../model/feed";
import { RelatedFeed } from "./related-feed";
import { RelatedThread } from "./related-thread";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

const NO_THREAD: ThreadSettings = {};

export interface RelatedTableProps {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly parentKey?: string;
  readonly relation: RelationDef;
  readonly limit: number;
  readonly title?: string;
  readonly activeId?: string;
  readonly most?: number;
  readonly more?: { readonly label: string; readonly onOpen: () => void };
  readonly onOpen?: (resource: string, id: string) => void;
}

export function RelatedTable(props: RelatedTableProps): ReactElement {
  return (
    <CellSurfaceScope value="list">
      <RelatedTableBody {...props} />
    </CellSurfaceScope>
  );
}

function RelatedTableBody({
  parent,
  parentId,
  parentKey,
  relation,
  limit,
  title,
  activeId,
  most,
  more,
  onOpen,
}: RelatedTableProps): ReactElement | null {
  const admin = useAdmin();
  const names = useRelationNames(parent.def);
  const { threads } = useSettings();
  const child = admin.findResource(relation.resource);
  const name = title ?? names.get(relation.name) ?? relation.label;
  const [resolved] = useRelationParents(
    parent,
    parentId,
    parentKey === undefined ? [relation] : [],
  );
  const key = parentKey ?? resolved;
  if (child === undefined || key === undefined) return null;
  const thread = threads?.[`${parent.def.name}.${relation.name}`];
  const messages = thread === false ? undefined : messagePlan(child.def.fields);
  const declared = (parent.def.relations ?? []).some((item) => item.name === relation.name);
  const plan = feedPlan(admin, child.def, relation);
  const feed = plan !== undefined && declared && typeof thread !== "object";
  if (messages !== undefined && !feed)
    return (
      <RelatedThread
        parent={parent}
        parentId={String(key)}
        relation={relation}
        child={child}
        plan={messages}
        settings={typeof thread === "object" ? thread : NO_THREAD}
        limit={limit}
        title={name}
      />
    );
  if (feed)
    return (
      <RelatedFeed
        parent={parent}
        parentId={String(key)}
        relation={relation}
        child={child}
        plan={plan}
        limit={limit}
        title={name}
      />
    );
  return (
    <RelatedSection
      parent={parent}
      parentId={String(key)}
      parentRecordId={parentId}
      relation={relation}
      child={child}
      limit={limit}
      onOpen={onOpen}
      title={name}
      {...(activeId === undefined ? {} : { activeId })}
      {...(most === undefined ? {} : { most })}
      {...(more === undefined ? {} : { more })}
    />
  );
}
