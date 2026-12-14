import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Announcements, DragEndEvent, UniqueIdentifier } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRowHandle } from "@/shared/ui/reui";
import { Button } from "@/shared/ui/shadcn";

const DRAG_DISTANCE_PX = 4;

export function RowDragContext({
  ids,
  name,
  onDrop,
  children,
}: {
  readonly ids: readonly string[];
  readonly name: (id: string) => string;
  readonly onDrop: (id: string, over: string) => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_DISTANCE_PX } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const title = (id: UniqueIdentifier) => name(String(id));
  const place = (id: UniqueIdentifier | undefined) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      t(($) => $.list.reorder.picked, { title: title(active.id), position: place(active.id) }),
    onDragOver: ({ active, over }) =>
      over === null
        ? undefined
        : t(($) => $.list.reorder.over, {
            title: title(active.id),
            position: place(over.id),
            count: ids.length,
          }),
    onDragEnd: ({ active, over }) =>
      t(($) => $.list.reorder.dropped, {
        title: title(active.id),
        position: place(over?.id ?? active.id),
      }),
    onDragCancel: ({ active }) =>
      t(($) => $.list.reorder.canceled, { title: title(active.id), position: place(active.id) }),
  };
  const end = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return;
    onDrop(String(active.id), String(over.id));
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t(($) => $.list.reorder.instructions) },
      }}
      onDragEnd={end}
    >
      <SortableContext items={[...ids]} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function RowDragHandle({
  title,
  tabbable,
}: {
  readonly title: string;
  readonly tabbable: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const handle = useRowHandle();
  if (handle === undefined) return null;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      data-slot="row-drag-handle"
      {...handle}
      tabIndex={tabbable ? 0 : -1}
      aria-label={t(($) => $.list.reorder.handle, { title })}
      onClick={(event) => event.stopPropagation()}
      className="cursor-grab touch-none data-dragging:cursor-grabbing"
    >
      <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={1.5} />
    </Button>
  );
}
