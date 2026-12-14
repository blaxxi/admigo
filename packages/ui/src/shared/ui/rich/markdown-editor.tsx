import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FIELD_SURFACE } from "@/shared/ui/data/field-surface";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";
import { Textarea } from "@/shared/ui/shadcn/textarea";
import { Markdown } from "./markdown";

export interface MarkdownEditorProps {
  readonly id: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}

const ROWS = 8;

export function MarkdownEditor({
  id,
  value,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: MarkdownEditorProps): ReactElement {
  const { t } = useTranslation();
  return (
    <Tabs data-slot="markdown-editor" defaultValue="write" className="gap-1.5">
      <TabsList className="self-start">
        <TabsTrigger value="write">{t(($) => $.form.write)}</TabsTrigger>
        <TabsTrigger value="preview">{t(($) => $.form.preview)}</TabsTrigger>
      </TabsList>
      <TabsContent value="write">
        <Textarea
          id={id}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          rows={ROWS}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={cn(FIELD_SURFACE, "font-mono text-xs")}
        />
      </TabsContent>
      <TabsContent
        value="preview"
        className={cn(FIELD_SURFACE, "min-h-40 overflow-auto px-3 py-2")}
      >
        {value.trim() === "" ? (
          <p className="text-sm text-text-tertiary">{t(($) => $.form.nothingToPreview)}</p>
        ) : (
          <Markdown>{value}</Markdown>
        )}
      </TabsContent>
    </Tabs>
  );
}
