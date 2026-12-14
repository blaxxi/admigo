import type { AdminResource } from "@admigo/core";
import type { OperationSectionSource } from "@/shared/config";
import { createContext, useContext } from "react";
import type { ReactElement, ReactNode } from "react";

export interface RecordPreviewProps {
  readonly resource: AdminResource;
  readonly id: string;
}

export type RenderRecordPreview = (props: RecordPreviewProps) => ReactNode;

const RecordPreviewContext = createContext<RenderRecordPreview | undefined>(undefined);

export function RecordPreviewProvider({
  value,
  children,
}: {
  readonly value: RenderRecordPreview;
  readonly children: ReactNode;
}): ReactElement {
  return <RecordPreviewContext value={value}>{children}</RecordPreviewContext>;
}

export function useRecordPreview(): RenderRecordPreview | undefined {
  return useContext(RecordPreviewContext);
}

export interface SectionPreviewProps {
  readonly resource: AdminResource;
  readonly record: Readonly<Record<string, unknown>>;
  readonly source: OperationSectionSource;
}

export type RenderSectionPreview = (props: SectionPreviewProps) => ReactNode;

const SectionPreviewContext = createContext<RenderSectionPreview | undefined>(undefined);

export function SectionPreviewProvider({
  value,
  children,
}: {
  readonly value: RenderSectionPreview;
  readonly children: ReactNode;
}): ReactElement {
  return <SectionPreviewContext value={value}>{children}</SectionPreviewContext>;
}

export function useSectionPreview(): RenderSectionPreview | undefined {
  return useContext(SectionPreviewContext);
}

type RelationDef = NonNullable<AdminResource["def"]["relations"]>[number];

export interface RelatedListProps {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly parentKey?: string;
  readonly relation: RelationDef;
  readonly limit: number;
  readonly title?: string;
}

export type RenderRelatedList = (props: RelatedListProps) => ReactNode;

const RelatedListContext = createContext<RenderRelatedList | undefined>(undefined);

export function RelatedListProvider({
  value,
  children,
}: {
  readonly value: RenderRelatedList;
  readonly children: ReactNode;
}): ReactElement {
  return <RelatedListContext value={value}>{children}</RelatedListContext>;
}

export function useRelatedList(): RenderRelatedList | undefined {
  return useContext(RelatedListContext);
}
