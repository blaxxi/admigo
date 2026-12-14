import * as React from "react";
import {
  useCascaderActions,
  useCascaderHighlight,
  useCascaderState,
} from "@/shared/ui/reui/cascader/cascader-context";
import {
  CascaderItem,
  CascaderItems,
  getCascaderMoreProps,
} from "@/shared/ui/reui/cascader/cascader-item";
import {
  defaultRangeExtractor,
  useVirtualizer,
  type Range,
  type Virtualizer,
} from "@tanstack/react-virtual";

export interface UseCascaderVirtualizerOptions {
  count: number;
  getScrollElement: () => HTMLElement | null;
  estimateSize?: number;
  overscan?: number;
  getItemKey: (index: number) => string | number;
  activeIndex?: number;
}

export type CascaderVirtualizer = Virtualizer<HTMLElement, HTMLElement>;

export function useCascaderVirtualizer({
  count,
  getScrollElement,
  estimateSize = 32,
  overscan = 8,
  getItemKey,
  activeIndex = -1,
}: UseCascaderVirtualizerOptions): CascaderVirtualizer {
  const active = activeIndex >= 0 && activeIndex < count ? activeIndex : -1;

  const rangeExtractor = React.useCallback(
    (range: Range) => {
      const indices = new Set(defaultRangeExtractor(range));
      if (active !== -1) indices.add(active);
      return Array.from(indices).sort((a, b) => a - b);
    },
    [active],
  );

  const measureEstimate = React.useCallback(() => estimateSize, [estimateSize]);

  const virtualizer = useVirtualizer<HTMLElement, HTMLElement>({
    count,
    getScrollElement,
    estimateSize: measureEstimate,
    overscan,
    getItemKey,
    rangeExtractor,
  });

  React.useEffect(() => {
    if (active === -1) return;
    virtualizer.scrollToIndex(active, { align: "auto" });
  }, [active, count, virtualizer]);

  return virtualizer;
}

interface CascaderVirtualGutter {
  block: number;
  inline: number;
}

const NO_GUTTER: CascaderVirtualGutter = { block: 0, inline: 0 };

function useCascaderVirtualGutter(contentElement: HTMLElement | null): CascaderVirtualGutter {
  const [gutter, setGutter] = React.useState<CascaderVirtualGutter>(NO_GUTTER);

  React.useLayoutEffect(() => {
    if (!contentElement) return;
    const styles = getComputedStyle(contentElement);
    const block = Number.parseFloat(styles.paddingTop) || 0;
    const inline = Number.parseFloat(styles.paddingInlineStart || styles.paddingLeft) || 0;
    setGutter((previous) =>
      previous.block === block && previous.inline === inline ? previous : { block, inline },
    );
  }, [contentElement]);

  return gutter;
}

function cascaderVirtualRowStyle(
  start: number,
  gutter: CascaderVirtualGutter,
): React.CSSProperties {
  return {
    position: "absolute",
    top: 0,
    insetInlineStart: gutter.inline,
    insetInlineEnd: gutter.inline,
    transform: `translateY(${start + gutter.block}px)`,
  };
}

function cascaderScrollElement(content: HTMLElement | null): HTMLElement | null {
  if (!content) return null;
  return content.closest<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? content;
}

function CascaderVirtualSpacer({
  height,
  onContentElement,
}: {
  height: number;
  onContentElement: (element: HTMLElement | null) => void;
}) {
  return (
    <div
      ref={(node) => onContentElement(node?.parentElement ?? null)}
      role="presentation"
      data-slot="cascader-virtual-spacer"
      style={{ height }}
    />
  );
}

export interface CascaderVirtualItemsProps {
  estimateSize?: number;
  overscan?: number;
}

function CascaderVirtualItems(props: CascaderVirtualItemsProps) {
  const { virtualized, registerVirtualRenderer } = useCascaderActions();

  React.useLayoutEffect(() => registerVirtualRenderer(), [registerVirtualRenderer]);

  if (!virtualized) return <CascaderItems />;

  return <CascaderVirtualRows {...props} />;
}

function CascaderVirtualRows({ estimateSize, overscan }: CascaderVirtualItemsProps) {
  const {
    estimateRowSize,
    overscan: rootOverscan,
    mode,
    isBranch,
    isSelectable,
    isSelected,
    isIndeterminate,
  } = useCascaderActions();
  const { renderedItems, treeRows, deepResults, loadStates } = useCascaderState();
  const highlight = useCascaderHighlight();

  const [contentElement, setContentElement] = React.useState<HTMLElement | null>(null);
  const gutter = useCascaderVirtualGutter(contentElement);

  const tree = mode === "tree";
  const count = tree ? treeRows.length : renderedItems.length;
  const showPath = !tree && deepResults !== null;

  const getItemKey = React.useCallback(
    (index: number) => (tree ? treeRows[index]?.node.value : renderedItems[index]?.value) ?? index,
    [tree, treeRows, renderedItems],
  );

  const virtualizer = useCascaderVirtualizer({
    count,
    getScrollElement: () => cascaderScrollElement(contentElement),
    estimateSize: estimateSize ?? estimateRowSize,
    overscan: overscan ?? rootOverscan,
    getItemKey,
    activeIndex: highlight.index,
  });

  return (
    <>
      <CascaderVirtualSpacer
        height={virtualizer.getTotalSize()}
        onContentElement={setContentElement}
      />
      {virtualizer.getVirtualItems().map((row) => {
        const flat = tree ? treeRows[row.index] : undefined;
        const node = tree ? flat?.node : renderedItems[row.index];
        if (!node) return null;

        return (
          <CascaderItem
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            style={cascaderVirtualRowStyle(row.start, gutter)}
            node={node}
            index={row.index}
            depth={flat?.depth}
            expanded={flat?.expanded}
            branch={flat ? flat.branch : isBranch(node)}
            selectable={isSelectable(node)}
            selected={isSelected(node)}
            indeterminate={isIndeterminate(node)}
            {...getCascaderMoreProps(node, loadStates)}
            showPath={showPath}
            aria-setsize={flat ? flat.setSize : count}
            aria-posinset={flat ? flat.posInSet : row.index + 1}
          />
        );
      })}
    </>
  );
}

export { CascaderVirtualItems };
