import { ArrowUpRight01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { createContext, use } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { StatusHue } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { displayPhone, valueIdentityHue, webHref } from "@/shared/lib";
import { HueDot, StatusText, Tag } from "@/shared/ui/data";
import { Hint } from "@/shared/ui/blocks";
import { SiteIcon } from "../site-icon";
import { CopyButton, EntityAvatar } from "@/shared/ui/identity";
import { linkText } from "../../model/field-roles";
import type { GlyphKind } from "@/shared/ui/identity";

export function EmptyCell({
  dash = false,
  text,
  hint,
}: {
  readonly dash?: boolean;
  readonly text?: string | undefined;
  readonly hint?: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (text !== undefined && hint !== undefined && hint !== "")
    return (
      <Hint content={hint}>
        <TextCell className="text-text-tertiary">{text}</TextCell>
      </Hint>
    );
  if (text !== undefined) return <TextCell className="text-text-tertiary">{text}</TextCell>;
  const label = (
    <span data-slot="cell-empty" className="sr-only">
      {t(($) => $.cells.empty)}
    </span>
  );
  if (!dash) return label;
  return (
    <span className="text-text-tertiary">
      <span aria-hidden>—</span>
      {label}
    </span>
  );
}

export function TextCell({
  children,
  className,
  lines,
  title,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly lines?: number | undefined;
  readonly title?: string | undefined;
}): ReactElement {
  if (lines === undefined)
    return <span className={cn("block truncate", className)}>{children}</span>;
  return (
    <span title={title} style={{ WebkitLineClamp: lines }} className={cn(LINES, className)}>
      {children}
    </span>
  );
}

export const LINES =
  "overflow-hidden [display:-webkit-box] [-webkit-box-orient:vertical] whitespace-normal break-words";

export function NumberCell({
  children,
  strong = false,
  title,
}: {
  readonly children: ReactNode;
  readonly strong?: boolean;
  readonly title?: string | undefined;
}): ReactElement {
  return (
    <span
      title={title}
      className={cn(
        "block truncate text-end tabular-nums",
        strong ? "text-text-strong" : "text-text",
        "[[data-tone]_&]:text-inherit [[data-slot=thread-meta]_&]:text-inherit",
      )}
    >
      {children}
    </span>
  );
}

export function StatusCell({
  kind,
  hue,
  label,
  lead,
}: {
  readonly kind: GlyphKind;
  readonly hue: StatusHue;
  readonly label: string;
  readonly lead?: ReactNode;
}): ReactElement {
  return <StatusText kind={kind} hue={hue} label={label} lead={lead} />;
}

export function TagCell({
  hueKey,
  label,
  site,
}: {
  readonly hueKey: string;
  readonly label: string;
  readonly site?: string | undefined;
}) {
  const hue = valueIdentityHue(hueKey);
  return (
    <Tag
      label={label}
      hue={hue}
      className="shrink"
      mark={
        site === undefined ? undefined : <SiteIcon domain={site} fallback={<HueDot hue={hue} />} />
      }
    />
  );
}

export function Sited({
  site,
  children,
}: {
  readonly site: string | undefined;
  readonly children: ReactElement;
}): ReactElement {
  if (site === undefined) return children;
  return (
    <span data-slot="cell-site" className="flex min-w-0 items-center gap-1.5">
      <SiteIcon domain={site} fallback={null} />
      {children}
    </span>
  );
}

function CopyOnHover({ value }: { readonly value: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <CopyButton
      value={value}
      label={t(($) => $.cells.copy, { value })}
      copiedLabel={t(($) => $.cells.copied)}
      tabbable={false}
      className="hidden group-hover/cell:inline-flex group-focus-within/cell:inline-flex"
    />
  );
}

const LINK =
  "truncate rounded-sm outline-none transition-colors duration-instant hover:text-text-strong hover:underline focus-visible:focus-inset";

export const DetailValue = createContext(false);

export function AtBreak({ text }: { readonly text: string }): ReactNode {
  const at = text.indexOf("@") + 1;
  if (at === 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <wbr />
      {text.slice(at)}
    </>
  );
}

const MAIL_ADDRESS = /^[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)*\.\p{L}{2,}$/u;

export function EmailCell({
  value,
  person = false,
}: {
  readonly value: string;
  readonly person?: boolean;
}): ReactElement {
  const detailed = use(DetailValue);
  const avatar = person ? (
    <EntityAvatar name={value} hueKey={`email:${value.toLowerCase()}`} shape="person" size={16} />
  ) : null;
  if (!MAIL_ADDRESS.test(value)) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        {avatar}
        <TextCell>{value}</TextCell>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      {avatar === null ? null : <span className="me-0.5 flex shrink-0">{avatar}</span>}
      <a
        href={`mailto:${value}`}
        className={cn(LINK, detailed && "whitespace-normal wrap-anywhere")}
        onClick={(event) => event.stopPropagation()}
      >
        {detailed ? <AtBreak text={value} /> : value}
      </a>
      <CopyOnHover value={value} />
    </span>
  );
}

export function LinkCell({ value }: { readonly value: string }): ReactElement {
  const { t } = useTranslation();
  const href = webHref(value);
  if (href === undefined) return <TextCell>{value}</TextCell>;
  const shown = linkText(href);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={href}
        aria-label={t(($) => $.lists.opens, { value: shown })}
        className={cn(LINK, "inline-flex min-w-0 items-center gap-0.5")}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="truncate">{shown}</span>
        <HugeiconsIcon
          icon={ArrowUpRight01Icon}
          strokeWidth={1.5}
          aria-hidden
          className="size-3.5 shrink-0 text-icon"
        />
      </a>
      <CopyOnHover value={href} />
    </span>
  );
}

export function PhoneCell({ value }: { readonly value: string }): ReactElement {
  const format = useFormat();
  const phone = displayPhone(value, format.phoneCountry);
  const shown = phone.text;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <a
        href={phone.uri ?? `tel:${value}`}
        className={cn(LINK, "tabular-nums")}
        onClick={(event) => event.stopPropagation()}
      >
        {shown}
      </a>
      <CopyOnHover value={shown} />
    </span>
  );
}

export function CodeCell({
  value,
  title = value,
}: {
  readonly value: string;
  readonly title?: string;
}): ReactElement {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span
        title={title}
        className="truncate font-mono text-xs text-text in-data-tone:text-current"
      >
        {value}
      </span>
      <CopyOnHover value={value} />
    </span>
  );
}

export function BooleanCell({
  value,
  label,
}: {
  readonly value: boolean;
  readonly label?: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (label !== undefined)
    return <TextCell className={value ? "text-text" : "text-text-secondary"}>{label}</TextCell>;
  if (!value) return <TextCell className="text-text-tertiary">{t(($) => $.cells.no)}</TextCell>;
  return (
    <span className="flex items-center text-text">
      <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.5} className="size-3.5" />
      <span className="sr-only">{t(($) => $.cells.yes)}</span>
    </span>
  );
}
