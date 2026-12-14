import type { FieldDef } from "@admigo/core";
import {
  Calendar03Icon,
  CheckmarkSquare02Icon,
  CircleIcon,
  Coins01Icon,
  File01Icon,
  GridTableIcon,
  HashtagIcon,
  Image01Icon,
  Link01Icon,
  LinkSquare02Icon,
  LanguageSquareIcon,
  Mail01Icon,
  SmartPhone01Icon,
  Tag01Icon,
  TextIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useFieldKind } from "@/shared/config";
import { isGallery } from "../model/gallery";
import { isPhone, isPhoneList } from "../model/presentation";
import { listShape } from "../model/structure";

const BY_TYPE: Readonly<Record<FieldDef["type"], IconSvgElement>> = {
  string: TextIcon,
  text: TextIcon,
  email: Mail01Icon,
  url: Link01Icon,
  number: HashtagIcon,
  integer: HashtagIcon,
  money: Coins01Icon,
  boolean: CheckmarkSquare02Icon,
  date: Calendar03Icon,
  datetime: Calendar03Icon,
  enum: CircleIcon,
  json: GridTableIcon,
  object: GridTableIcon,
  list: GridTableIcon,
  translatable: LanguageSquareIcon,
  relation: LinkSquare02Icon,
  file: File01Icon,
  image: Image01Icon,
};

export function fieldIcon(field: FieldDef): IconSvgElement {
  if (isPhone(field) || isPhoneList(field)) return SmartPhone01Icon;
  if (isGallery(field)) return Image01Icon;
  if (field.type === "list" && listShape(field) === "chips") return Tag01Icon;
  if (field.type === "list" && field.items !== undefined) {
    const lead = field.items.type === "object" ? itemSummaryField(field.items) : field.items;
    if (lead !== undefined) return fieldIcon(lead);
  }
  return BY_TYPE[field.type];
}

function itemSummaryField(item: FieldDef): FieldDef | undefined {
  const parts = item.fields ?? [];
  return parts.find(isPhone) ?? parts.find((part) => part.type === "url" || part.type === "image");
}

const ICON = "size-3.5 shrink-0 text-icon";

export function FieldIcon({
  field,
  resource,
  className,
}: {
  readonly field: FieldDef;
  readonly resource?: string;
  readonly className?: string;
}): ReactElement {
  const Icon = useFieldKind(field, resource)?.Icon;
  if (Icon !== undefined) return <Icon className={cn(ICON, className)} />;
  return (
    <HugeiconsIcon icon={fieldIcon(field)} strokeWidth={1.5} className={cn(ICON, className)} />
  );
}
