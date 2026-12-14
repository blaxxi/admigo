import type { ReactElement } from "react";
import { builtInKind } from "@/shared/config";
import type { KindInputProps, KindValueProps } from "@/shared/config";
import { htmlText, Markdown, markdownText, MarkdownEditor, RichTextEditor } from "@/shared/ui/rich";
import { filledText } from "@/shared/lib";

function PlainLine({ text: shown }: KindValueProps<string>): ReactElement {
  return <span className="block truncate text-text-secondary">{shown}</span>;
}

function RenderedMarkdown({ value, field }: KindValueProps<string>): ReactElement {
  return (
    <Markdown citations={field.markers === "citations"} className="min-w-0">
      {value}
    </Markdown>
  );
}

function RenderedHtml({ value }: KindValueProps<string>): ReactElement {
  return (
    <Markdown html className="min-w-0">
      {value}
    </Markdown>
  );
}

function MarkdownInput({
  id,
  value,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: KindInputProps<string>): ReactElement {
  return (
    <MarkdownEditor
      id={id}
      value={value ?? ""}
      invalid={invalid}
      describedBy={describedBy}
      onChange={(next) => onChange(next === "" ? null : next)}
      onBlur={onBlur}
    />
  );
}

function HtmlInput({
  id,
  value,
  label,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: KindInputProps<string>): ReactElement | null {
  return (
    <RichTextEditor
      id={id}
      value={value ?? ""}
      label={label}
      invalid={invalid}
      describedBy={describedBy}
      onChange={(next) => onChange(next === "" ? null : next)}
      onBlur={onBlur}
    />
  );
}

export const markdownKind = builtInKind<string>({
  name: "markdown",
  match: (field) => field.format === "markdown",
  parse: filledText,
  text: (value) => markdownText(value),
  cell: PlainLine,
  value: RenderedMarkdown,
  input: MarkdownInput,
});

export const htmlKind = builtInKind<string>({
  name: "html",
  match: (field) => field.format === "html",
  parse: filledText,
  text: (value) => htmlText(value),
  cell: PlainLine,
  value: RenderedHtml,
  input: HtmlInput,
});
