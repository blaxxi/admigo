import { Link01Icon, MagicWand01Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { isEqual } from "es-toolkit/predicate";
import { useState } from "react";
import type { ReactElement } from "react";
import { customAlphabet } from "nanoid";
import { useTranslation } from "react-i18next";
import { transformed } from "@/entities/resource";
import { Button, Textarea } from "@/shared/ui/shadcn";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { BARE, Shell } from "./field-shell";
import type { FieldInputProps } from "./field-input";
import { placeholderOf, textOf } from "../model/input-values";

const URL_PREFIX = "https://";

const SCHEME = /^[a-z][a-z\d+.-]*:/iu;

const LINES_MIN = 3;

const LINES_MAX = 12;

function linesOf(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function LinesInput(props: FieldInputProps): ReactElement {
  const lines = Array.isArray(props.value)
    ? props.value.filter((item): item is string => typeof item === "string")
    : [];
  const joined = lines.join("\n");
  const [draft, setDraft] = useState(joined);
  const text = isEqual(linesOf(draft), lines) ? draft : joined;
  return (
    <Textarea
      id={props.id}
      aria-invalid={props.invalid}
      aria-describedby={props.describedBy}
      onBlur={props.onBlur}
      rows={Math.min(Math.max(lines.length + 1, LINES_MIN), LINES_MAX)}
      placeholder={placeholderOf(props.field, props.field.emptyText)}
      value={text}
      onChange={(event) => {
        setDraft(event.target.value);
        props.onChange(linesOf(event.target.value));
      }}
      className={FIELD_SURFACE}
    />
  );
}

const GENERATED_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function GenerateButton({
  generate,
  onGenerate,
}: {
  readonly generate: { readonly alphabet?: string; readonly length: number };
  readonly onGenerate: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={t(($) => $.form.generate)}
      title={t(($) => $.form.generate)}
      onClick={() =>
        onGenerate(customAlphabet(generate.alphabet ?? GENERATED_ALPHABET, generate.length)())
      }
    >
      <HugeiconsIcon icon={MagicWand01Icon} strokeWidth={1.5} className="size-4" />
    </Button>
  );
}

export function TextInput(props: FieldInputProps): ReactElement {
  const { field, value, invalid, describedBy, onChange, onBlur, id, compact, status } = props;
  const email = field.type === "email";
  const url = field.type === "url";
  const text = textOf(value);
  return (
    <Shell
      compact={compact}
      status={status}
      prefix={
        props.icon === false ? undefined : email ? (
          <HugeiconsIcon icon={Mail01Icon} strokeWidth={1.5} className="size-4" />
        ) : url ? (
          <HugeiconsIcon icon={Link01Icon} strokeWidth={1.5} className="size-4" />
        ) : undefined
      }
      suffix={
        field.generate === undefined || !("length" in field.generate) ? undefined : (
          <GenerateButton generate={field.generate} onGenerate={onChange} />
        )
      }
    >
      <input
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onBlur={() => {
          if (url && text !== "" && !SCHEME.test(text)) onChange(`${URL_PREFIX}${text}`);
          onBlur();
        }}
        type={email ? "email" : url ? "url" : "text"}
        placeholder={placeholderOf(field, field.emptyText ?? (url ? URL_PREFIX : undefined))}
        inputMode={email ? "email" : url ? "url" : undefined}
        autoComplete={email ? "email" : "off"}
        value={text}
        onChange={(event) => onChange(transformed(field, event.target.value))}
        className={BARE}
      />
    </Shell>
  );
}
