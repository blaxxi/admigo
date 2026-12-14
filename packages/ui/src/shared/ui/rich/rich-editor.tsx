import { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import type { RichTextEditorProps } from "./rich-text-editor";

const Editor = lazy(async () => ({ default: (await import("./rich-text-editor")).RichTextEditor }));

export function RichTextEditor(props: RichTextEditorProps): ReactElement {
  return (
    <Suspense fallback={<Skeleton className="h-32 w-full rounded-md" />}>
      <Editor {...props} />
    </Suspense>
  );
}
