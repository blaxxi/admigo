import {
  Heading02Icon,
  LeftToRightListBulletIcon,
  LeftToRightListNumberIcon,
  TextBoldIcon,
  TextItalicIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { cn } from "cn";
import { useEffect, useRef } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FIELD_SURFACE } from "@/shared/ui/data/field-surface";
import { Toggle } from "@/shared/ui/shadcn/toggle";

export interface RichTextEditorProps {
  readonly id: string;
  readonly value: string;
  readonly label: string;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}

const EMPTY_DOCUMENT = "<p></p>";

interface Mark {
  readonly name: "bold" | "italic" | "heading" | "bulletList" | "orderedList";
  readonly icon: IconSvgElement;
  readonly run: (editor: Editor) => void;
}

const MARKS: readonly Mark[] = [
  { name: "bold", icon: TextBoldIcon, run: (editor) => editor.chain().focus().toggleBold().run() },
  {
    name: "italic",
    icon: TextItalicIcon,
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    name: "heading",
    icon: Heading02Icon,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    name: "bulletList",
    icon: LeftToRightListBulletIcon,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    name: "orderedList",
    icon: LeftToRightListNumberIcon,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
];

function Toolbar({ editor }: { readonly editor: Editor }): ReactElement {
  const { t } = useTranslation();
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      Object.fromEntries(MARKS.map((mark) => [mark.name, current.isActive(mark.name)])),
  });
  return (
    <div
      role="toolbar"
      aria-label={t(($) => $.form.formatting)}
      className="flex items-center gap-0.5 border-b border-border p-1"
    >
      {MARKS.map((mark) => (
        <Toggle
          key={mark.name}
          size="sm"
          pressed={active[mark.name] === true}
          aria-label={t(($) => $.form.marks[mark.name])}
          onPressedChange={() => mark.run(editor)}
        >
          <HugeiconsIcon icon={mark.icon} strokeWidth={1.5} className="size-4" />
        </Toggle>
      ))}
    </div>
  );
}

export function RichTextEditor({
  id,
  value,
  label,
  invalid,
  describedBy,
  onChange,
  onBlur,
}: RichTextEditorProps): ReactElement | null {
  const emitted = useRef(value);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false, underline: false })],
    content: value,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        "aria-invalid": String(invalid),
        ...(describedBy === undefined ? {} : { "aria-describedby": describedBy }),
        class: "rich-text min-h-24 px-3 py-2 outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      const html = current.getHTML();
      const next = html === EMPTY_DOCUMENT ? "" : html;
      emitted.current = next;
      onChange(next);
    },
    onBlur,
  });
  useEffect(() => {
    if (editor.isDestroyed || value === emitted.current) return;
    emitted.current = value;
    if (editor.getHTML() !== value && !(value === "" && editor.isEmpty))
      editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);
  return (
    <div
      data-slot="rich-text-editor"
      className={cn(FIELD_SURFACE, "flex flex-col focus-within:focus-ring-field")}
    >
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}
