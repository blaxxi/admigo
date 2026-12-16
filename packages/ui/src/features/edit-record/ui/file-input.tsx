import { Cancel01Icon, CloudUploadIcon, File01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import type { DragEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { fileSize, useUiLocale } from "@/shared/i18n";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { Button } from "@/shared/ui/shadcn";
import type { FieldInputProps } from "./field-input";

const IMAGE_FILES = "image/*";
const IMAGE_TYPE = /^image\//u;
const ZONE =
  "flex min-h-(--field-h) w-full min-w-0 items-center gap-2 px-2 py-1 focus-within:focus-ring-field has-aria-invalid:border-destructive data-over:border-ring data-over:bg-fill-subtle";
const BROWSE =
  "shrink-0 cursor-pointer rounded-sm font-medium text-text-strong underline underline-offset-2 transition-colors duration-instant hover:text-text";

function usePreview(file: File | undefined): string | undefined {
  const [preview, setPreview] = useState<{ readonly of: File; readonly url: string }>();
  useEffect(() => {
    if (file === undefined || !IMAGE_TYPE.test(file.type)) return undefined;
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") setPreview({ of: file, url: reader.result });
    });
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  return preview !== undefined && preview.of === file ? preview.url : undefined;
}

export function FileInput(props: FieldInputProps): ReactElement {
  const { field, value, invalid, describedBy, onBlur, onChange, id } = props;
  const { t } = useTranslation();
  const { locale } = useUiLocale();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const file = value instanceof File ? value : undefined;
  const preview = usePreview(file);
  const pictures = field.type === "image";
  const accept = field.file?.accept?.join(",") ?? (pictures ? IMAGE_FILES : undefined);
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    const [dropped] = event.dataTransfer.files;
    if (dropped !== undefined) onChange(dropped);
  };
  const clear = () => {
    if (input.current !== null) input.current.value = "";
    onChange(null);
    input.current?.focus();
  };
  return (
    <div
      data-slot="file-picker"
      data-over={over || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(FIELD_SURFACE, ZONE, file === undefined && "border-dashed text-text-secondary")}
    >
      <input
        ref={input}
        id={id}
        type="file"
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={onBlur}
        {...(accept === undefined ? {} : { accept })}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className="sr-only"
      />
      {file === undefined ? (
        <>
          <HugeiconsIcon
            icon={CloudUploadIcon}
            strokeWidth={1.5}
            className="size-4 shrink-0 text-icon"
          />
          <span className="min-w-0">
            {t(($) => (pictures ? $.form.dropImage : $.form.dropFile))}{" "}
            <label htmlFor={id} className={BROWSE}>
              {t(($) => $.form.chooseFile)}
            </label>
          </span>
        </>
      ) : (
        <>
          {preview === undefined ? (
            <HugeiconsIcon
              icon={File01Icon}
              strokeWidth={1.5}
              className="size-4 shrink-0 text-icon"
            />
          ) : (
            <img
              src={preview}
              alt={file.name}
              className="size-6 shrink-0 rounded-sm bg-fill-subtle object-cover"
            />
          )}
          <span className="min-w-0 flex-1 truncate text-text-strong" title={file.name}>
            {file.name}
          </span>
          <span className="shrink-0 text-xs text-text-tertiary tabular-nums">
            {fileSize(file.size, locale)}
          </span>
          <label htmlFor={id} className={BROWSE}>
            {t(($) => $.form.replaceFile)}
          </label>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t(($) => $.form.removeFile, { name: file.name })}
            className="-me-1 shrink-0"
            onClick={clear}
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} className="size-3.5" />
          </Button>
        </>
      )}
    </div>
  );
}
