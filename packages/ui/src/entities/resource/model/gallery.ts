import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, Id, OperationDef, ResourceDef } from "@admigo/core";
import { snakeCase } from "es-toolkit/string";
import { imageSource } from "./field-roles";
import { fieldOperations } from "./field-operations";
import { idOf } from "@/shared/lib";
import { pathCount } from "./links";

export interface GalleryImage {
  readonly key: string;
  readonly id: Id | undefined;
  readonly url: string;
  readonly width: number | undefined;
  readonly height: number | undefined;
}

export interface GalleryOperations {
  readonly upload?: OperationDef;
  readonly order?: OperationDef;
  readonly remove?: OperationDef;
}

const URL_NAMES = /^(url|src|href|path|image|image_url|thumbnail)$/;
const SIZE_NAMES: ReadonlySet<string> = new Set(["width", "height"]);
const ORDER_NAMES: ReadonlySet<string> = new Set(["position", "order", "sort", "rank"]);
const BINARY: ReadonlySet<FieldDef["type"]> = new Set(["image", "file"]);
const WRITES: ReadonlySet<OperationDef["method"]> = new Set(["put", "patch", "post"]);

function urlPart(item: FieldDef): FieldDef | undefined {
  const parts = item.fields ?? [];
  return (
    parts.find((part) => part.type === "image") ??
    parts.find(
      (part) => URL_NAMES.test(part.name) && (part.type === "string" || part.type === "url"),
    )
  );
}

const PHOTO_WORDS = /(^|_)(photos?|images?|pictures?|screenshots?|thumbnails?|covers?|gallery)$/i;
const ADDRESS_ITEMS: ReadonlySet<FieldDef["type"]> = new Set(["string", "url"]);

function holdsImages(field: FieldDef): boolean {
  const item = field.items;
  if (item === undefined) return false;
  return item.type === "image" || (ADDRESS_ITEMS.has(item.type) && PHOTO_WORDS.test(field.name));
}

export function isPhotoList(field: FieldDef): boolean {
  return isGallery(field) && PHOTO_WORDS.test(snakeCase(field.name));
}

export function isGallery(field: FieldDef): boolean {
  const item = field.items;
  if (field.type !== "list" || item === undefined) return false;
  if (holdsImages(field)) return true;
  if (item.type !== "object") return false;
  const url = urlPart(item);
  if (url === undefined) return false;
  return url.type === "image" || (item.fields ?? []).some((part) => SIZE_NAMES.has(part.name));
}

function sizeOf(value: unknown): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

function orderOf(item: Readonly<Record<string, unknown>>): number {
  for (const name of ORDER_NAMES) {
    const value = item[name];
    if (typeof value === "number") return value;
  }
  return Number.POSITIVE_INFINITY;
}

export function galleryImages(field: FieldDef, value: unknown): readonly GalleryImage[] {
  if (!Array.isArray(value) || field.items === undefined) return [];
  const item = field.items;
  const plain = holdsImages(field);
  const url = plain ? undefined : urlPart(item);
  const images = value.flatMap((entry: unknown, index) => {
    if (plain && imageSource(entry) !== undefined && typeof entry === "string") {
      return [
        {
          order: index,
          image: { key: entry, id: undefined, url: entry, width: undefined, height: undefined },
        },
      ];
    }
    if (!isRecord(entry) || url === undefined) return [];
    const src = entry[url.name];
    if (typeof src !== "string" || imageSource(src) === undefined) return [];
    const id = idOf(entry["id"]);
    return [
      {
        order: orderOf(entry),
        image: {
          key: id === undefined ? src : String(id),
          id,
          url: src,
          width: sizeOf(entry["width"]),
          height: sizeOf(entry["height"]),
        },
      },
    ];
  });
  return images
    .map((entry, index) => ({ ...entry, index }))
    .sort((left, right) => left.order - right.order || left.index - right.index)
    .map((entry) => entry.image);
}

function bodyHas(operation: OperationDef, test: (field: FieldDef) => boolean): boolean {
  return (operation.body?.fields ?? []).some(test);
}

export function galleryOperations(
  operations: readonly OperationDef[],
  def: ResourceDef,
  name: string,
): GalleryOperations {
  const owned = fieldOperations(operations, def, name);
  const upload = owned.find(
    (operation) =>
      operation.method === "post" && bodyHas(operation, (field) => BINARY.has(field.type)),
  );
  const order = owned.find(
    (operation) =>
      WRITES.has(operation.method) &&
      operation !== upload &&
      pathCount(operation) === 1 &&
      bodyHas(operation, (field) => field.type === "list"),
  );
  const remove = owned.find(
    (operation) => operation.method === "delete" && pathCount(operation) === 2,
  );
  return {
    ...(upload === undefined ? {} : { upload }),
    ...(order === undefined ? {} : { order }),
    ...(remove === undefined ? {} : { remove }),
  };
}
