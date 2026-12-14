import { colorKind, countryKind, htmlKind, markdownKind } from "@/features/edit-record";
import { BUILT_IN_CELL_KINDS } from "@/entities/resource";
import type { FieldKind } from "@/shared/config";

export const BUILT_IN_KINDS: readonly FieldKind[] = [
  colorKind,
  markdownKind,
  htmlKind,
  countryKind,
  ...BUILT_IN_CELL_KINDS,
];
