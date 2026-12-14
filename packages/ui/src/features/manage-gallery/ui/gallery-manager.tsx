import type { AdminResource, FieldDef, Id } from "@admigo/core";
import {
  AlertCircleIcon,
  Cancel01Icon,
  CloudUploadIcon,
  Delete02Icon,
  DragDropIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useId, useMemo, useState } from "react";
import type { DragEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { galleryImages, galleryOperations, GalleryThumb } from "@/entities/resource";
import type { GalleryImage } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { Lightbox } from "@/shared/ui/media";
import { Sortable, SortableItem, SortableItemHandle } from "@/shared/ui/reui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Progress,
} from "@/shared/ui/shadcn";
import { useGalleryEdits } from "../model/use-gallery-edits";
import { useGalleryUpload } from "../model/use-gallery-upload";
import type { GalleryUpload, PendingUpload } from "../model/use-gallery-upload";

export interface GalleryManagerProps {
  readonly resource: AdminResource;
  readonly recordId: Id;
  readonly field: FieldDef;
  readonly value: unknown;
}

const TILE =
  "group/tile relative aspect-square overflow-hidden rounded-md bg-fill-subtle after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--border)]";
const TILE_BUTTON =
  "absolute top-1 flex size-(--control-h) items-center justify-center rounded-sm bg-background/90 text-text-secondary opacity-0 shadow-edge outline-none transition-[opacity,color] duration-instant hover:text-text-strong focus-visible:opacity-100 focus-visible:focus-ring group-hover/tile:opacity-100 [@media(hover:none)]:opacity-100";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2";

function useOrderedImages(images: readonly GalleryImage[]) {
  const [moved, setMoved] = useState<{ readonly base: string; readonly keys: readonly string[] }>();
  const base = images.map((image) => image.key).join(",");
  const keys = moved?.base === base ? moved.keys : images.map((image) => image.key);
  const byKey = new Map(images.map((image) => [image.key, image]));
  const ordered = keys.flatMap((key) => {
    const image = byKey.get(key);
    return image === undefined ? [] : [image];
  });
  return {
    ordered,
    keys,
    move: (next: readonly string[]) => setMoved({ base, keys: next }),
    reset: () => setMoved(undefined),
  };
}

function PendingTile({
  upload,
  item,
}: {
  readonly upload: GalleryUpload;
  readonly item: PendingUpload;
}): ReactElement {
  const { t } = useTranslation();
  const failed = item.error !== undefined;
  const label = useId();
  return (
    <li data-slot="pending-upload" className={cn(TILE, "flex flex-col")} aria-busy={!failed}>
      {item.preview === undefined ? null : (
        <img
          src={item.preview}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-40"
        />
      )}
      <div className="relative mt-auto flex flex-col gap-1 bg-background/85 p-1.5">
        <p id={label} className="truncate text-2xs text-text-strong" title={item.name}>
          {failed
            ? t(($) => $.gallery.failed, { name: item.name })
            : t(($) => $.gallery.uploading, { name: item.name })}
        </p>
        {failed ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-xs"
            onClick={() => upload.retry(item.id)}
          >
            {t(($) => $.gallery.retry)}
          </Button>
        ) : (
          <Progress value={item.percent ?? null} aria-labelledby={label} />
        )}
      </div>
      <button
        type="button"
        aria-label={t(($) => $.gallery.cancel, { name: item.name })}
        onClick={() => upload.cancel(item.id)}
        className={cn(TILE_BUTTON, "end-1 opacity-100")}
      >
        <HugeiconsIcon
          icon={failed ? AlertCircleIcon : Cancel01Icon}
          strokeWidth={1.5}
          className="size-3.5"
        />
      </button>
    </li>
  );
}

function DropZone({
  onFiles,
}: {
  readonly onFiles: (files: readonly File[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const input = useId();
  const [over, setOver] = useState(false);
  const take = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <div
      data-slot="gallery-drop"
      data-over={over || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={take}
      className="flex min-h-10 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-md border border-dashed border-border-strong px-3 py-2 text-sm text-text-secondary transition-colors duration-fast data-over:border-ring data-over:bg-fill-subtle"
    >
      <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={1.5} className="size-4 text-icon" />
      <span>{t(($) => $.gallery.drop)}</span>
      <label
        htmlFor={input}
        className="cursor-pointer rounded-sm font-medium text-text-strong underline underline-offset-2 transition-colors duration-instant hover:text-text has-focus-visible:focus-ring"
      >
        {t(($) => $.gallery.browse)}
        <input
          id={input}
          type="file"
          accept="image/*"
          multiple
          aria-label={t(($) => $.gallery.add)}
          className="sr-only"
          onChange={(event) => {
            onFiles([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
      </label>
      <span className="text-xs text-text-tertiary">· {t(($) => $.gallery.types)}</span>
    </div>
  );
}

export function GalleryManager({
  resource,
  recordId,
  field,
  value,
}: GalleryManagerProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const operations = useMemo(
    () => galleryOperations(admin.config.operations, resource.def, field.name),
    [admin, resource.def, field.name],
  );
  const images = useMemo(() => galleryImages(field, value), [field, value]);
  const { ordered, keys, move, reset } = useOrderedImages(images);
  const edits = useGalleryEdits(resource, recordId, operations);
  const upload = useGalleryUpload(operations.upload, recordId, () => void edits.refresh());
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const [removing, setRemoving] = useState<GalleryImage | undefined>(undefined);
  const count = ordered.length;
  const { reorder, remove } = edits;
  const announce = (index: number | undefined) => (index === undefined ? 0 : index + 1);
  const positionOf = (id: unknown) => keys.indexOf(String(id));
  const tiles = ordered.map((image, index) => (
    <SortableItem
      key={image.key}
      value={image.key}
      disabled={reorder === undefined}
      data-slot="gallery-tile"
      role="listitem"
      tabIndex={-1}
      className={TILE}
      render={<li />}
    >
      <GalleryThumb
        image={image}
        label={t(($) => $.gallery.open, { index: index + 1, count })}
        onOpen={() => setViewing(index)}
        eager
        className="relative block size-full"
      />
      {reorder === undefined || count < 2 ? null : (
        <SortableItemHandle
          render={
            <button type="button" aria-label={t(($) => $.gallery.move, { index: index + 1 })} />
          }
          className={cn(TILE_BUTTON, "start-1")}
        >
          <HugeiconsIcon icon={DragDropIcon} strokeWidth={1.5} className="size-3.5" />
        </SortableItemHandle>
      )}
      {remove === undefined || image.id === undefined ? null : (
        <button
          type="button"
          aria-label={t(($) => $.gallery.remove, { index: index + 1 })}
          onClick={() => setRemoving(image)}
          className={cn(TILE_BUTTON, "end-1")}
        >
          <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} className="size-3.5" />
        </button>
      )}
    </SortableItem>
  ));
  return (
    <div data-slot="gallery-manager" className="flex flex-col gap-2">
      {count === 0 && (upload?.pending.length ?? 0) === 0 ? (
        <p className="text-sm text-text-secondary">{t(($) => $.gallery.empty)}</p>
      ) : (
        <Sortable
          value={[...keys]}
          getItemValue={(key) => key}
          strategy="grid"
          onValueChange={move}
          onValueCommit={(next) => {
            const ids = next.flatMap((key) => {
              const id = ordered.find((image) => image.key === key)?.id;
              return id === undefined ? [] : [id];
            });
            void reorder?.(ids).catch(reset);
          }}
          accessibility={{
            screenReaderInstructions: { draggable: t(($) => $.gallery.instructions) },
            announcements: {
              onDragStart: ({ active }) =>
                t(($) => $.gallery.picked, { index: announce(positionOf(active.id)) }),
              onDragOver: ({ over }) =>
                over === null
                  ? undefined
                  : t(($) => $.gallery.moved, { index: announce(positionOf(over.id)) }),
              onDragEnd: ({ over }) =>
                over === null
                  ? undefined
                  : t(($) => $.gallery.dropped, { index: announce(positionOf(over.id)) }),
              onDragCancel: () => t(($) => $.gallery.canceled),
            },
          }}
          render={<ul aria-label={t(($) => $.gallery.carousel)} className={GRID} />}
        >
          {tiles}
          {upload?.pending.map((item) => (
            <PendingTile key={item.id} upload={upload} item={item} />
          ))}
        </Sortable>
      )}
      {upload === undefined ? null : <DropZone onFiles={upload.add} />}
      <Lightbox
        images={ordered.map((image) => ({
          src: image.url,
          ...(image.width === undefined ? {} : { width: image.width }),
          ...(image.height === undefined ? {} : { height: image.height }),
        }))}
        index={viewing}
        onClose={() => setViewing(undefined)}
      />
      <AlertDialog
        open={removing !== undefined}
        onOpenChange={(open) => (open ? undefined : setRemoving(undefined))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(($) => $.gallery.removeTitle)}</AlertDialogTitle>
            <AlertDialogDescription>{t(($) => $.gallery.removeBody)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t(($) => $.form.cancel)}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (removing?.id !== undefined) void remove?.(removing.id);
                setRemoving(undefined);
              }}
            >
              {t(($) => $.gallery.removeConfirm)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
