import { isRecord } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { Cancel01Icon, CloudUploadIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { get } from "es-toolkit/compat";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { imageSource } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { Button, Tabs, TabsList, TabsTrigger } from "@/shared/ui/shadcn";

type Upload = NonNullable<FieldDef["upload"]>;

export interface StagedUploadProps {
  readonly id: string;
  readonly field: FieldDef;
  readonly label: string;
  readonly value: unknown;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly onChange: (value: unknown) => void;
  readonly onBlur: () => void;
}

interface Staged {
  readonly key: string;
  readonly url: string | undefined;
}

const DEFAULT_PARAM = "file";
const IMAGES = "image/*";

function keyField(field: FieldDef, upload: Upload): string | undefined {
  const parts = field.items?.fields;
  if (parts === undefined) return undefined;
  const last = upload.key.split(".").at(-1) ?? upload.key;
  return (
    parts.find((part) => part.name === last)?.name ??
    parts.find((part) => part.type === "string" || part.type === "url" || part.type === "image")
      ?.name
  );
}

function itemKey(item: unknown, name: string | undefined): string | undefined {
  if (typeof item === "string") return item;
  if (!isRecord(item) || name === undefined) return undefined;
  const key = item[name];
  return typeof key === "string" ? key : undefined;
}

function locked(upload: Upload, item: unknown): boolean {
  const rule = upload.readOnlyWhen;
  if (rule === undefined) return false;
  return evaluateRule(rule, isRecord(item) ? { ...item } : { value: item });
}

function Thumb({ source, text }: { readonly source: string | undefined; readonly text: string }) {
  const image = imageSource(source);
  return image === undefined ? (
    <span className="truncate px-2 text-xs text-text-secondary">{text}</span>
  ) : (
    <img src={image} alt={text} className="size-full object-contain" />
  );
}

export function StagedUpload({
  id,
  field,
  label,
  value,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: StagedUploadProps): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const input = useId();
  const upload = field.upload;
  const [previews, setPreviews] = useState<ReadonlyMap<string, string>>(new Map());
  const groupField =
    upload?.groupBy === undefined
      ? undefined
      : field.items?.fields?.find((part) => part.name === upload.groupBy);
  const groups = groupField?.enumValues?.map(String) ?? [];
  const [group, setGroup] = useState<string | undefined>(groups[0]);
  const send = useMutation({
    mutationFn: async (file: File): Promise<Staged | undefined> => {
      if (upload === undefined) return undefined;
      const body = await admin.invoke(upload.operation, {
        body: { [upload.param ?? DEFAULT_PARAM]: file },
      });
      const key: unknown = get(body, upload.key);
      if (typeof key !== "string") return undefined;
      const url: unknown = upload.url === undefined ? undefined : get(body, upload.url);
      return { key, url: typeof url === "string" ? url : undefined };
    },
  });
  if (upload === undefined) return null;
  const many = field.type === "list";
  const name = keyField(field, upload);
  const items: readonly unknown[] = many
    ? Array.isArray(value)
      ? value
      : []
    : value === null || value === undefined || value === ""
      ? []
      : [value];
  const shown = items
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item }) =>
        group === undefined ||
        upload.groupBy === undefined ||
        (isRecord(item) && String(item[upload.groupBy]) === group),
    );
  const add = async (files: FileList | null) => {
    for (const file of files ?? []) {
      const staged = await send.mutateAsync(file);
      if (staged === undefined) continue;
      if (staged.url !== undefined)
        setPreviews((current) => new Map(current).set(staged.key, staged.url ?? ""));
      if (!many) {
        onChange(staged.key);
        continue;
      }
      const entry =
        name === undefined
          ? staged.key
          : {
              [name]: staged.key,
              ...(upload.groupBy === undefined || group === undefined
                ? {}
                : { [upload.groupBy]: group }),
            };
      onChange([...(Array.isArray(value) ? value : []), entry]);
    }
    onBlur();
  };
  return (
    <div data-slot="staged-upload" className="flex min-w-0 flex-col gap-2">
      {groups.length === 0 ? null : (
        <Tabs value={group} onValueChange={(next) => setGroup(String(next))}>
          <TabsList>
            {groups.map((option) => (
              <TabsTrigger key={option} value={option}>
                {groupField?.enumLabels?.[option] ?? option}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        {shown.map(({ item, index }) => {
          const key = itemKey(item, name) ?? "";
          const readOnly = locked(upload, item);
          return (
            <li
              key={`${key}:${String(index)}`}
              data-slot="staged-item"
              data-read-only={readOnly ? "" : undefined}
              className="relative flex aspect-square items-center justify-center overflow-hidden rounded-md bg-fill-subtle"
            >
              <Thumb source={previews.get(key) ?? key} text={key} />
              {readOnly ? null : (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  aria-label={t(($) => $.links.remove, { title: key })}
                  className="absolute end-1 top-1"
                  onClick={() =>
                    onChange(many ? items.filter((_, position) => position !== index) : null)
                  }
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} className="size-3.5" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <label
        htmlFor={input}
        className={cn(
          FIELD_SURFACE,
          "flex h-(--field-h) cursor-pointer items-center justify-center gap-1.5 border-dashed text-sm text-text-secondary",
        )}
      >
        <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={1.5} className="size-4" />
        {send.isPending ? t(($) => $.form.uploading) : t(($) => $.form.upload, { field: label })}
        <input
          id={input}
          data-field={id}
          type="file"
          multiple={many}
          className="sr-only"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          accept={
            (field.file ?? field.items?.file)?.accept?.join(",") ??
            (field.type === "image" || field.items?.type === "image" ? IMAGES : undefined)
          }
          onChange={(event) => void add(event.target.files)}
        />
      </label>
    </div>
  );
}
