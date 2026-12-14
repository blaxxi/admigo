import type { ComponentProps, CSSProperties, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type {
  CollisionDetection,
  DragCancelEvent,
  DragEndEvent,
  DragStartEvent,
  DropAnimation,
  KeyboardCodes,
  Modifiers,
  UniqueIdentifier,
} from "@dnd-kit/core";
import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  getFirstCollision,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import {
  defaultAnimateLayoutChanges,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  type AnimateLayoutChanges,
  type SortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useVirtualizer } from "@tanstack/react-virtual";
import { createPortal } from "react-dom";

import { cn } from "cn";

interface KanbanContextProps {
  itemIds: Readonly<Record<string, readonly string[]>>;
  columnIds: string[];
  activeId: UniqueIdentifier | null;
  isColumn: (id: UniqueIdentifier) => boolean;
  modifiers?: Modifiers;
}

const KanbanContext = createContext<KanbanContextProps>({
  itemIds: {},
  columnIds: [],
  activeId: null,
  isColumn: () => false,
  modifiers: undefined,
});

const NO_ATTRIBUTES: DraggableAttributes = {
  role: "button",
  tabIndex: 0,
  "aria-disabled": false,
  "aria-pressed": undefined,
  "aria-roledescription": "sortable",
  "aria-describedby": "",
};

const ColumnContext = createContext<{
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners | undefined;
  isDragging?: boolean;
  disabled?: boolean;
}>({
  attributes: NO_ATTRIBUTES,
  listeners: undefined,
  isDragging: false,
  disabled: false,
});

const ItemContext = createContext<{
  listeners: DraggableSyntheticListeners | undefined;
  isDragging?: boolean;
  disabled?: boolean;
}>({
  listeners: undefined,
  isDragging: false,
  disabled: false,
});

const IsOverlayContext = createContext(false);

const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

const dropAnimationConfig: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: "0.4",
      },
    },
  }),
};

const subscribeToNothing = () => () => {};
const getIsMounted = () => true;
const getIsMountedOnServer = () => false;

const MOUSE_SENSOR_OPTIONS = { activationConstraint: { distance: 10 } };
const TOUCH_SENSOR_OPTIONS = {
  activationConstraint: { delay: 250, tolerance: 5 },
};
const KEYBOARD_CODES: KeyboardCodes = {
  start: ["Space"],
  cancel: ["Escape"],
  end: ["Space", "Enter"],
};
const KEYBOARD_SENSOR_OPTIONS = {
  coordinateGetter: sortableKeyboardCoordinates,
  keyboardCodes: KEYBOARD_CODES,
};
const MEASURING_CONFIG = {
  droppable: { strategy: MeasuringStrategy.Always },
};

export interface KanbanMoveEvent {
  event: DragEndEvent;
  activeContainer: string;
  activeIndex: number;
  overContainer: string;
  overIndex: number;
}

export interface KanbanRootProps<T> extends Omit<
  useRender.ComponentProps<"div">,
  "children" | "onDragStart" | "onDragEnd"
> {
  value: Readonly<Record<string, readonly T[]>>;
  getItemValue: (item: T) => string;
  children: ReactNode;
  onMove: (event: KanbanMoveEvent) => void;
  onDragStart?: (event: DragStartEvent) => void;
  onDragEnd?: (event: DragEndEvent) => void;
  onDragCancel?: (event: DragCancelEvent) => void;
  accessibility?: ComponentProps<typeof DndContext>["accessibility"];
  modifiers?: Modifiers;
}

function Kanban<T>({
  value,
  getItemValue,
  children,
  className,
  render,
  onMove,
  onDragStart,
  onDragEnd,
  onDragCancel,
  accessibility,
  modifiers,
  ...props
}: KanbanRootProps<T>) {
  const columns = value;
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE_SENSOR_OPTIONS),
    useSensor(TouchSensor, TOUCH_SENSOR_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR_OPTIONS),
  );

  const columnIds = useMemo(() => Object.keys(columns), [columns]);

  const isColumn = useCallback(
    (id: UniqueIdentifier) => columnIds.includes(String(id)),
    [columnIds],
  );

  const findContainer = useCallback(
    (id: UniqueIdentifier) => {
      if (isColumn(id)) return String(id);
      return columnIds.find((key) =>
        (columns[key] ?? []).some((item) => getItemValue(item) === id),
      );
    },
    [columns, columnIds, getItemValue, isColumn],
  );

  const lastOverIdRef = useRef<UniqueIdentifier | null>(null);
  const collisionDetection = useCallback<CollisionDetection>(
    (args) => {
      if (!args.pointerCoordinates) {
        return rectIntersection({
          ...args,
          droppableContainers: args.droppableContainers.filter((container) =>
            isColumn(container.id),
          ),
        });
      }

      let overId = getFirstCollision(pointerWithin(args), "id");
      if (overId != null) {
        if (isColumn(overId)) {
          const itemIds = new Set((columns[String(overId)] ?? []).map(getItemValue));
          overId =
            closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter((container) =>
                itemIds.has(String(container.id)),
              ),
            })[0]?.id ?? overId;
        }
        lastOverIdRef.current = overId;
        return [{ id: overId }];
      }

      return lastOverIdRef.current != null
        ? [{ id: lastOverIdRef.current }]
        : rectIntersection(args);
    },
    [columns, getItemValue, isColumn],
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      lastOverIdRef.current = null;
      setActiveId(event.active.id);
      onDragStart?.(event);
    },
    [onDragStart],
  );

  const handleDragCancel = useCallback(
    (event: DragCancelEvent) => {
      lastOverIdRef.current = null;
      setActiveId(null);
      onDragCancel?.(event);
    },
    [onDragCancel],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      lastOverIdRef.current = null;
      setActiveId(null);
      onDragEnd?.(event);
      if (!over || isColumn(active.id)) return;
      const activeContainer = findContainer(active.id);
      const overContainer = findContainer(over.id);
      if (!activeContainer || !overContainer) return;
      const activeItems = columns[activeContainer] ?? [];
      const overItems = columns[overContainer] ?? [];
      const activeIndex = activeItems.findIndex((item) => getItemValue(item) === active.id);
      const overIndex = isColumn(over.id)
        ? overItems.length
        : overItems.findIndex((item) => getItemValue(item) === over.id);
      onMove({ event, activeContainer, activeIndex, overContainer, overIndex });
    },
    [columns, findContainer, getItemValue, isColumn, onMove, onDragEnd],
  );

  const itemIds = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(columns).map(([key, items]) => [key, items.map(getItemValue)]),
      ),
    [columns, getItemValue],
  );

  const contextValue = useMemo(
    () => ({
      itemIds,
      columnIds,
      activeId,
      isColumn,
      modifiers,
    }),
    [itemIds, columnIds, activeId, isColumn, modifiers],
  );

  const defaultProps = {
    "data-slot": "kanban",
    "data-dragging": activeId !== null,
    className: cn(activeId !== null && "cursor-grabbing!", className),
    children,
  };

  return (
    <KanbanContext.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        modifiers={modifiers}
        accessibility={accessibility}
        measuring={MEASURING_CONFIG}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {useRender({
          defaultTagName: "div",
          render,
          props: mergeProps<"div">(defaultProps, props),
        })}
      </DndContext>
    </KanbanContext.Provider>
  );
}

export type KanbanBoardProps = useRender.ComponentProps<"div">;

function KanbanBoard({ className, render, ...props }: KanbanBoardProps) {
  const { columnIds } = useContext(KanbanContext);

  const defaultProps = {
    "data-slot": "kanban-board",
    className: cn("grid auto-rows-fr gap-4 sm:grid-cols-3", className),
    children: props.children,
  };

  return (
    <SortableContext items={columnIds} strategy={rectSortingStrategy}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </SortableContext>
  );
}

export interface KanbanColumnProps extends useRender.ComponentProps<"div"> {
  value: string;
  disabled?: boolean;
}

function KanbanColumn({ value, className, render, disabled, ...props }: KanbanColumnProps) {
  const isOverlay = useContext(IsOverlayContext);

  const {
    setNodeRef,
    transform,
    transition,
    attributes,
    listeners,
    isDragging: isSortableDragging,
    isOver,
  } = useSortable({
    id: value,
    disabled: { draggable: true, droppable: disabled === true || isOverlay },
    animateLayoutChanges,
  });

  const { activeId, isColumn } = useContext(KanbanContext);
  const isColumnDragging = activeId ? isColumn(activeId) : false;

  const style: CSSProperties = {
    transition,
    transform: CSS.Transform.toString(transform),
  };

  const defaultProps = isOverlay
    ? {
        "data-slot": "kanban-column",
        "data-value": value,
        "data-dragging": true,
        className: cn("group/kanban-column flex flex-col", className),
        children: props.children,
      }
    : {
        "data-slot": "kanban-column",
        "data-value": value,
        "data-dragging": isSortableDragging,
        "data-disabled": disabled,
        "data-over": isOver && activeId !== null ? "" : undefined,
        ref: setNodeRef,
        style,
        className: cn("group/kanban-column flex flex-col", className),
        children: props.children,
      };

  return (
    <ColumnContext.Provider
      value={
        isOverlay
          ? {
              attributes: NO_ATTRIBUTES,
              listeners: undefined,
              isDragging: true,
              disabled: false,
            }
          : { attributes, listeners, isDragging: isColumnDragging, disabled }
      }
    >
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </ColumnContext.Provider>
  );
}

export interface KanbanItemProps extends useRender.ComponentProps<"div"> {
  value: string;
  disabled?: boolean;
  asHandle?: boolean;
}

function KanbanItem({ value, className, render, disabled, asHandle, ...props }: KanbanItemProps) {
  const isOverlay = useContext(IsOverlayContext);

  const {
    setNodeRef,
    transform,
    transition,
    attributes,
    listeners,
    isDragging: isSortableDragging,
  } = useSortable({
    id: value,
    disabled: disabled === true || isOverlay,
    animateLayoutChanges,
  });

  const { activeId, isColumn } = useContext(KanbanContext);
  const isItemDragging = activeId ? !isColumn(activeId) : false;

  const style: CSSProperties = {
    transition,
    transform: CSS.Transform.toString(transform),
  };

  const defaultProps = isOverlay
    ? {
        "data-slot": "kanban-item",
        "data-value": value,
        "data-dragging": true,
        className: cn(className),
        children: props.children,
      }
    : {
        "data-slot": "kanban-item",
        "data-value": value,
        "data-dragging": isSortableDragging,
        "data-disabled": disabled,
        ref: setNodeRef,
        style,
        ...attributes,
        ...(asHandle === true ? listeners : {}),
        className: cn(
          isSortableDragging && "z-50 opacity-50",
          asHandle === true && !disabled && "cursor-grab",
          className,
        ),
        children: props.children,
      };

  return (
    <ItemContext.Provider
      value={
        isOverlay
          ? { listeners: undefined, isDragging: true, disabled: false }
          : { listeners, isDragging: isItemDragging, disabled }
      }
    >
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </ItemContext.Provider>
  );
}

export interface KanbanItemHandleProps extends useRender.ComponentProps<"div"> {
  cursor?: boolean;
}

function KanbanItemHandle({ className, render, cursor = true, ...props }: KanbanItemHandleProps) {
  const { listeners, isDragging, disabled } = useContext(ItemContext);

  const defaultProps = {
    "data-slot": "kanban-item-handle",
    "data-dragging": isDragging,
    "data-disabled": disabled,
    ...listeners,
    className: cn(
      cursor && !disabled && (isDragging ? "cursor-grabbing!" : "cursor-grab!"),
      className,
    ),
    children: props.children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

export interface KanbanColumnContentProps extends useRender.ComponentProps<"div"> {
  value: string;
  strategy?: SortingStrategy;
}

function KanbanColumnContent({
  value,
  className,
  render,
  strategy = verticalListSortingStrategy,
  ...props
}: KanbanColumnContentProps) {
  const { itemIds } = useContext(KanbanContext);

  const defaultProps = {
    "data-slot": "kanban-column-content",
    className: cn("flex flex-col gap-2", className),
    children: props.children,
  };

  return (
    <SortableContext items={[...(itemIds[value] ?? [])]} strategy={strategy}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </SortableContext>
  );
}

export interface KanbanVirtualListProps<T> extends Omit<ComponentProps<"div">, "children"> {
  items: readonly T[];
  getKey: (item: T) => string;
  estimate: number;
  gap: number;
  overscan: number;
  endAhead: number;
  onEndReached?: () => void;
  renderItem: (item: T) => ReactNode;
}

function KanbanVirtualList<T>({
  items,
  getKey,
  estimate,
  gap,
  overscan,
  endAhead,
  onEndReached,
  renderItem,
  className,
  ...props
}: KanbanVirtualListProps<T>) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => estimate,
    gap,
    overscan,
    getItemKey: (index) => {
      const item = items[index];
      return item === undefined ? index : getKey(item);
    },
  });
  const shown = virtual.getVirtualItems();
  const last = shown.at(-1)?.index ?? -1;
  useEffect(() => {
    if (items.length > 0 && last >= items.length - endAhead) onEndReached?.();
  }, [last, items.length, endAhead, onEndReached]);
  return (
    <div ref={scroller} data-slot="kanban-virtual-list" className={className} {...props}>
      <div className="relative w-full" style={{ blockSize: virtual.getTotalSize() }}>
        {shown.map((entry) => {
          const item = items[entry.index];
          if (item === undefined) return null;
          return (
            <div
              key={entry.key}
              role="listitem"
              data-index={entry.index}
              ref={virtual.measureElement}
              className="absolute inset-x-0 top-0"
              style={{ transform: `translateY(${entry.start}px)` }}
            >
              {renderItem(item)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface KanbanOverlayProps extends Omit<ComponentProps<typeof DragOverlay>, "children"> {
  children?:
    ReactNode | ((params: { value: UniqueIdentifier; variant: "column" | "item" }) => ReactNode);
}

function KanbanOverlay({ children, className, ...props }: KanbanOverlayProps) {
  const { activeId, isColumn, modifiers } = useContext(KanbanContext);
  const mounted = useSyncExternalStore(subscribeToNothing, getIsMounted, getIsMountedOnServer);

  const variant = activeId ? (isColumn(activeId) ? "column" : "item") : "item";

  const content =
    activeId && children
      ? typeof children === "function"
        ? children({ value: activeId, variant })
        : children
      : null;

  if (!mounted) return null;

  return createPortal(
    <div data-admigo-portal="">
      <DragOverlay
        dropAnimation={dropAnimationConfig}
        modifiers={modifiers}
        className={cn("z-50", activeId && "cursor-grabbing", className)}
        {...props}
      >
        <IsOverlayContext.Provider value={true}>{content}</IsOverlayContext.Provider>
      </DragOverlay>
    </div>,
    document.body,
  );
}

export {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanItem,
  KanbanItemHandle,
  KanbanColumnContent,
  KanbanOverlay,
  KanbanVirtualList,
};
