import type { AdminResource, Query, ResourceDef } from "@admigo/core";
import { ArrowDataTransferVerticalIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { omit } from "es-toolkit/object";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useDebouncedCallback } from "@tanstack/react-pacer";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import type { ReactElement, Ref } from "react";
import { useTranslation } from "react-i18next";
import { defaultQuery, firstPage, listedFields, isSortableField } from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { phoneSearch } from "@/shared/lib";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import type { ListState } from "../model/use-list-state";

const SURFACE: LabelSurface = "list";

const SEARCH_WAIT_MS = 250;
const SEARCH_KEY = "/";
const ESCAPE = "Escape";

export function searchable(resource: AdminResource): boolean {
  return (
    resource.capabilities().search &&
    (resource.def.search === true || resource.def.globalSearch !== undefined)
  );
}

export function ListSearch({
  resource,
  state,
  trigger,
  request = 0,
}: {
  readonly resource: AdminResource;
  readonly state: ListState;
  readonly trigger?: Ref<HTMLButtonElement>;
  readonly request?: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const input = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState(state.query.search ?? "");
  const [open, setOpen] = useState(term !== "");
  const apply = useDebouncedCallback(
    async (next: string) => {
      const search = await phoneSearch(next.trim(), format.phoneCountry);
      const rest = omit(state.query, ["search"]);
      const query = search === "" ? rest : { ...rest, search };
      state.setQuery({ ...query, page: firstPage(query.page) }, { replace: true });
    },
    { wait: SEARCH_WAIT_MS },
  );
  const expand = () => {
    setOpen(true);
    requestAnimationFrame(() => input.current?.focus());
  };
  useHotkey(SEARCH_KEY, (event) => {
    event.preventDefault();
    expand();
  });
  const [seen, setSeen] = useState(request);
  if (request !== seen) {
    setSeen(request);
    setOpen(true);
  }
  useEffect(() => {
    if (open && seen > 0) input.current?.focus();
  }, [open, seen]);
  if (!searchable(resource)) return null;
  const placeholder = t(($) => $.list.search, { resource: label.resourceInline(resource.def) });
  if (!open) {
    return (
      <Button
        ref={trigger}
        variant="ghost"
        size="icon-sm"
        aria-label={placeholder}
        aria-keyshortcuts={SEARCH_KEY}
        onClick={expand}
        className="@max-[26rem]/toolbar:hidden"
      >
        <HugeiconsIcon icon={Search01Icon} strokeWidth={1.5} />
      </Button>
    );
  }
  return (
    <SearchBox
      inputRef={input}
      value={term}
      label={placeholder}
      keys={SEARCH_KEY}
      className="w-50 @max-[72rem]/toolbar:w-36"
      onChange={(next) => {
        setTerm(next);
        apply(next);
      }}
      onEscape={() => {
        setTerm("");
        apply("");
        setOpen(false);
      }}
      onBlur={() => {
        if (term === "") setOpen(false);
      }}
    />
  );
}

export function SearchBox({
  value,
  label,
  onChange,
  onEscape,
  onBlur,
  inputRef,
  keys,
  className,
}: {
  readonly value: string;
  readonly label: string;
  readonly onChange: (next: string) => void;
  readonly onEscape: () => void;
  readonly onBlur?: () => void;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly keys?: string;
  readonly className?: string;
}): ReactElement {
  return (
    <label
      className={cn(
        "flex h-(--control-h) items-center gap-1.5 rounded-md bg-background px-2 shadow-[inset_0_0_0_1px_var(--border-strong)] transition-shadow duration-fast focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
        className,
      )}
    >
      <HugeiconsIcon
        icon={Search01Icon}
        strokeWidth={1.5}
        className="size-3.5 shrink-0 text-icon"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        aria-label={label}
        placeholder={label}
        aria-keyshortcuts={keys}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== ESCAPE) return;
          onEscape();
          event.currentTarget.blur();
        }}
        onBlur={onBlur}
        className="min-w-0 flex-1 bg-transparent text-sm text-text-strong outline-none placeholder:text-text-tertiary [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  );
}

type Sort = Query["sort"][number];

function sameSort(left: readonly Sort[], right: readonly Sort[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function NamedSortMenu({
  options,
  state,
  initial,
}: {
  readonly options: NonNullable<NonNullable<ResourceDef["listing"]>["sortOptions"]>;
  readonly state: ListState;
  readonly initial: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const current = options.find((option) => option.value === state.query.sort[0]?.field);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <HugeiconsIcon icon={ArrowDataTransferVerticalIcon} strokeWidth={1.5} />
        <span data-toolbar-label className="toolbar-compact:sr-only">
          {current !== undefined && current.value !== initial
            ? t(($) => $.list.sortActive, { field: current.label })
            : t(($) => $.list.sort)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t(($) => $.list.sortBy)}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current?.value ?? ""}
            onValueChange={(value) =>
              state.setQuery({
                ...state.query,
                sort: [{ field: String(value), dir: "asc" }],
                page: firstPage(state.query.page),
              })
            }
          >
            {options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SortMenu({
  resource,
  state,
}: {
  readonly resource: AdminResource;
  readonly state: ListState;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const options = def.listing?.sortOptions;
  if (options !== undefined)
    return (
      <NamedSortMenu options={options} state={state} initial={defaultQuery(def).sort[0]?.field} />
    );
  const fields = listedFields(def).filter(
    (field) => isSortableField(field) && field.type !== "relation",
  );
  if (fields.length === 0) return null;
  const current = state.query.sort[0];
  const active = fields.find((field) => field.name === current?.field);
  const changed = !sameSort(state.query.sort, defaultQuery(def).sort);
  const apply = (sort: readonly Sort[]) =>
    state.setQuery({ ...state.query, sort, page: firstPage(state.query.page) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <HugeiconsIcon icon={ArrowDataTransferVerticalIcon} strokeWidth={1.5} />
        <span data-toolbar-label className="toolbar-compact:sr-only">
          {changed && active !== undefined
            ? t(($) => $.list.sortActive, { field: label.field(def, active, SURFACE) })
            : t(($) => $.list.sort)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t(($) => $.list.sortBy)}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current?.field ?? ""}
            onValueChange={(value) => {
              const picked = fields.find((field) => field.name === String(value));
              const dir = picked?.sortDirection ?? current?.dir ?? "asc";
              apply([{ field: String(value), dir }]);
            }}
          >
            {fields.map((field) => (
              <DropdownMenuRadioItem key={field.name} value={field.name}>
                {label.field(def, field, SURFACE)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {current === undefined ||
        fields.find((field) => field.name === current.field)?.sortDirection !== undefined ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t(($) => $.list.direction)}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={current.dir}
                onValueChange={(value) =>
                  apply([{ field: current.field, dir: value === "desc" ? "desc" : "asc" }])
                }
              >
                <DropdownMenuRadioItem value="asc">
                  {t(($) => $.list.sortAscending)}
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="desc">
                  {t(($) => $.list.sortDescending)}
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
