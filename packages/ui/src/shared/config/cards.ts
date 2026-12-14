import type { ReactNode } from "react";

type Row = Readonly<Record<string, unknown>>;

export interface RecordSlot {
  readonly record: Row;
  readonly id: string;
  readonly open: () => void;
  readonly save: (values: Row) => Promise<boolean>;
}

export interface GalleryCardSlot extends RecordSlot {
  readonly index: number;
  readonly selected: boolean;
  readonly select: (selected: boolean) => void;
  readonly title: string;
  readonly image: string | undefined;
  readonly facts: readonly string[];
  readonly value: (field: string) => ReactNode;
}

export interface CardParts {
  readonly image?: string;
  readonly badges?: readonly string[];
  readonly facts?: readonly string[];
}

export type CardSettings = CardParts | ((card: GalleryCardSlot) => ReactNode);
