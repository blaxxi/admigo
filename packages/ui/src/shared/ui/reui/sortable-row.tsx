import { useRender } from "@base-ui/react/use-render";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createContext, use } from "react";
import type { ComponentProps, ReactElement } from "react";

type Handle = Readonly<Record<string, unknown>>;

const HandleContext = createContext<Handle | undefined>(undefined);

export function SortableRow({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactElement<ComponentProps<"tr">>;
}): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const row = useRender({
    render: children,
    props: {
      ref: setNodeRef,
      style: {
        transform: CSS.Translate.toString(transform),
        transition,
        ...(isDragging ? { position: "relative", zIndex: 40 } : {}),
      },
      "data-dragging": isDragging ? "" : undefined,
    },
  });
  return <HandleContext value={{ ...attributes, ...listeners }}>{row}</HandleContext>;
}

export function useRowHandle(): Handle | undefined {
  return use(HandleContext);
}
