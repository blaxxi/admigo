import { json, jsonParseLinter } from "@codemirror/lang-json";
import { linter } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import { cn } from "cn";
import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import { FIELD_SURFACE } from "@/shared/ui/data/field-surface";

export interface JsonViewProps {
  readonly value: unknown;
  readonly label: string;
  readonly id?: string;
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly onChange?: (value: unknown) => void;
  readonly onBlur?: () => void;
  readonly className?: string;
}

const INDENT = 2;

const THEME = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--color-text)",
    fontSize: "var(--text-xs)",
  },
  ".cm-content": { fontFamily: "var(--font-mono)", caretColor: "var(--color-text-strong)" },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--color-text-tertiary)",
    border: "none",
  },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--color-fill-subtle)" },
  "&.cm-focused": { outline: "none" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "var(--color-fill-selected)",
  },
});

function pretty(value: unknown): string {
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, INDENT);
    } catch {
      return value;
    }
  }
  return value === undefined ? "" : JSON.stringify(value, null, INDENT);
}

function parsed(text: string): { readonly ok: boolean; readonly value: unknown } {
  if (text.trim() === "") return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, value: undefined };
  }
}

export function JsonEditor({
  value,
  label,
  id,
  invalid = false,
  describedBy,
  onChange,
  onBlur,
  className,
}: JsonViewProps): ReactElement {
  const editable = onChange !== undefined;
  const [text, setText] = useState(() => pretty(value));
  const extensions = useMemo(
    () => [
      json(),
      THEME,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        "aria-label": label,
        ...(id === undefined ? {} : { id }),
        ...(describedBy === undefined ? {} : { "aria-describedby": describedBy }),
        ...(invalid ? { "aria-invalid": "true" } : {}),
      }),
      ...(editable ? [linter(jsonParseLinter())] : []),
    ],
    [label, id, describedBy, invalid, editable],
  );
  return (
    <div
      data-slot="json-view"
      className={cn(
        editable ? FIELD_SURFACE : "rounded-md bg-fill-subtle",
        "min-w-0 overflow-hidden py-1",
        className,
      )}
    >
      <CodeMirror
        value={editable ? text : pretty(value)}
        theme="none"
        extensions={extensions}
        editable={editable}
        readOnly={!editable}
        basicSetup={{
          lineNumbers: editable,
          foldGutter: true,
          highlightActiveLine: editable,
          highlightActiveLineGutter: editable,
        }}
        onChange={(next) => {
          setText(next);
          const result = parsed(next);
          if (result.ok) onChange?.(result.value);
        }}
        onBlur={onBlur}
      />
    </div>
  );
}
