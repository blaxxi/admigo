import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Facts } from "@/shared/ui/blocks";

type Row = Readonly<Record<string, unknown>>;

export function DetailsToggle({
  open,
  controls,
  label,
  onToggle,
}: {
  readonly open: boolean;
  readonly controls: string;
  readonly label: string;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-slot="row-details-toggle"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className="pointer-events-auto relative -ms-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-icon outline-none transition-colors duration-fast before:absolute before:-inset-1 hover:bg-fill-subtle focus-visible:focus-ring"
    >
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={1.5}
        data-slot="chevron"
        className={cn("size-3 transition-transform duration-fast", open && "rotate-180")}
      />
    </button>
  );
}

export function RowDetailsFacts({
  name,
  value,
}: {
  readonly name: string;
  readonly value: Row;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Facts label={t(($) => $.list.rowDetails, { row: name })} value={value} className="text-xs" />
  );
}
