import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { CountBadge } from "@/shared/ui/data";
import { Lightbox, FallbackImage } from "@/shared/ui/media";
import { imageSource } from "../../model/field-roles";
import type { ImageFit } from "../../model/field-roles";
import { galleryImages } from "../../model/gallery";
import type { GalleryImage } from "../../model/gallery";
import { EmptyCell, TextCell } from "./values";

export function GalleryThumb({
  image,
  label,
  onOpen,
  className,
  eager = false,
  fit = "contain",
}: {
  readonly fit?: ImageFit;
  readonly image: GalleryImage;
  readonly label: string;
  readonly onOpen: () => void;
  readonly className?: string;
  readonly eager?: boolean;
}): ReactElement {
  return (
    <span
      className={
        className ??
        "relative size-8 max-h-[calc(var(--row-h)-4px)] shrink-0 overflow-hidden rounded-sm bg-fill-subtle after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--border)]"
      }
    >
      <FallbackImage
        src={image.url}
        alt=""
        width={image.width}
        height={image.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={cn(
          "size-full dark:brightness-90",
          fit === "cover" ? "object-cover" : "object-contain",
        )}
      />
      <button
        type="button"
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
        className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:focus-inset"
      />
    </span>
  );
}

export function GalleryCell({
  field,
  value,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | undefined>(undefined);
  const images = galleryImages(field, value);
  const [primary] = images;
  if (primary === undefined) return <EmptyCell />;
  return (
    <span data-slot="gallery-cell" className="flex min-w-0 items-center gap-1.5">
      <GalleryThumb
        image={primary}
        label={t(($) => $.gallery.open, { index: 1, count: images.length })}
        onOpen={() => setOpen(0)}
      />
      {images.length > 1 ? <CountBadge value={images.length - 1} prefix="+" /> : null}
      {open === undefined ? null : (
        <Lightbox
          images={images.map((image) => ({
            src: image.url,
            ...(image.width === undefined ? {} : { width: image.width }),
            ...(image.height === undefined ? {} : { height: image.height }),
          }))}
          index={open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </span>
  );
}

export function ImageCell({
  value,
  label,
  fit,
}: {
  readonly value: unknown;
  readonly label: string;
  readonly fit?: ImageFit;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const src = imageSource(value);
  if (src === undefined)
    return typeof value === "string" && value.trim() !== "" ? (
      <TextCell title={value}>{value}</TextCell>
    ) : (
      <EmptyCell />
    );
  return (
    <span data-slot="image-cell" className="flex min-w-0 items-center">
      <GalleryThumb
        image={{ key: src, id: undefined, url: src, width: undefined, height: undefined }}
        label={t(($) => $.gallery.openOne, { field: label })}
        onOpen={() => setOpen(true)}
        {...(fit === undefined ? {} : { fit })}
      />
      {open ? <Lightbox images={[{ src }]} index={0} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}
