import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useCallback, useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { swatchColor } from "@/entities/resource";
import type { ColorField } from "@/entities/resource";
import { HUE_PALETTE } from "@/shared/config";
import { useStoredJson, writeStoredJson } from "@/shared/lib";
import { FIELD_SURFACE } from "@/shared/ui/data";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerCopy,
  ColorPickerEyeDropper,
  ColorPickerFields,
  ColorPickerPanel,
  ColorPickerSlider,
  ColorPickerSwatches,
  ColorPickerTrigger,
} from "@/shared/ui/reui";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn";
import type { FieldInputProps } from "./field-input";
import { height } from "./field-shell";

const RECENT_KEY = "admigo:recent-colors";
const RECENT_MAX = 8;
const TRIGGER =
  "flex w-full min-w-0 items-center gap-2 px-2 text-start font-normal text-text-strong";

function recentColors(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, RECENT_MAX)
    : [];
}

function Swatch({ color }: { readonly color: string | undefined }): ReactElement {
  return (
    <span
      aria-hidden
      data-slot="color-swatch"
      className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--text-strong)_16%,transparent)]"
      style={{ background: color ?? "transparent" }}
    />
  );
}

function PaletteInput({
  props,
  values,
}: {
  readonly props: FieldInputProps;
  readonly values: readonly string[];
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(props.inline === true);
  const current = typeof props.value === "string" ? props.value : undefined;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) props.onBlur();
      }}
    >
      <PopoverTrigger
        render={
          <button
            id={props.id}
            type="button"
            aria-invalid={props.invalid}
            aria-describedby={props.describedBy}
            className={cn(FIELD_SURFACE, height(props.compact), TRIGGER, "cursor-pointer")}
          />
        }
      >
        <Swatch color={swatchColor(current)} />
        <span className="min-w-0 flex-1 truncate">
          {current === undefined ? t(($) => $.form.choose) : props.enumLabel(current)}
        </span>
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4 text-icon" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={props.label} className="w-auto max-w-72 p-2">
        <div role="radiogroup" aria-label={props.label} className="flex flex-wrap gap-1.5">
          {values.map((option) => {
            const checked = option === current;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={props.enumLabel(option)}
                title={props.enumLabel(option)}
                onClick={() => {
                  props.onChange(option);
                  props.onPick?.(option);
                  setOpen(false);
                }}
                className="grid size-7 cursor-pointer place-items-center rounded-full outline-none transition-transform duration-instant hover:scale-110 focus-visible:focus-ring"
                style={{ background: swatchColor(option) }}
              >
                {checked ? (
                  <HugeiconsIcon
                    icon={Tick02Icon}
                    strokeWidth={2.5}
                    className="size-3.5 text-white"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FreeInput({ props }: { readonly props: FieldInputProps }): ReactElement {
  const { t } = useTranslation();
  const paletteLabel = useId();
  const recentLabel = useId();
  const recent = useStoredJson(RECENT_KEY, recentColors);
  const remember = useCallback(
    (color: string | null) => {
      if (color === null) return;
      writeStoredJson(
        RECENT_KEY,
        [color, ...recent.filter((item) => item !== color)].slice(0, RECENT_MAX),
      );
    },
    [recent],
  );
  const labels = {
    placeholder: t(($) => $.form.choose),
    panelLabel: t(($) => $.form.color.open),
    openPicker: t(($) => $.form.color.open),
    area: t(($) => $.form.color.area),
    hue: t(($) => $.form.color.hue),
    hex: t(($) => $.form.color.hex),
    clear: t(($) => $.form.color.clear),
    swatches: t(($) => $.form.color.palette),
    eyeDropper: t(($) => $.form.color.eyeDropper),
    copy: t(($) => $.form.color.copy),
    copied: t(($) => $.form.color.copied),
    format: t(($) => $.form.color.format),
  };
  const value = typeof props.value === "string" && props.value !== "" ? props.value : null;
  return (
    <ColorPicker
      id={props.id}
      value={value}
      format="hex"
      invalid={props.invalid}
      aria-describedby={props.describedBy}
      defaultOpen={props.inline === true}
      i18n={{ labels }}
      onValueChange={(next) => props.onChange(next)}
      onValueCommit={remember}
      onOpenChange={(open) => {
        if (!open) props.onBlur();
      }}
    >
      <ColorPickerTrigger
        variant="ghost"
        className={cn(
          FIELD_SURFACE,
          height(props.compact),
          TRIGGER,
          "tabular-nums transition-[background-color,border-color,box-shadow]",
        )}
      />
      <ColorPickerContent align="start">
        <ColorPickerPanel>
          <ColorPickerArea />
          <div className="flex items-center gap-3">
            <ColorPickerEyeDropper />
            <ColorPickerSlider channel="hue" className="min-w-0 flex-1" />
            <ColorPickerCopy />
          </div>
          <ColorPickerFields />
          <div className="flex flex-col gap-1.5">
            <span id={paletteLabel} className="text-xs font-medium text-text-secondary">
              {t(($) => $.form.color.palette)}
            </span>
            <ColorPickerSwatches
              shape="circle"
              aria-labelledby={paletteLabel}
              colors={HUE_PALETTE.map((swatch) => ({
                value: swatch.hex,
                label: t(($) => $.form.color.hues[swatch.hue]),
              }))}
            />
          </div>
          {recent.length === 0 ? null : (
            <div className="flex flex-col gap-1.5">
              <span id={recentLabel} className="text-xs font-medium text-text-secondary">
                {t(($) => $.form.color.recent)}
              </span>
              <ColorPickerSwatches
                shape="circle"
                aria-labelledby={recentLabel}
                colors={[...recent]}
              />
            </div>
          )}
        </ColorPickerPanel>
      </ColorPickerContent>
    </ColorPicker>
  );
}

export function ColorInput({
  color,
  ...props
}: FieldInputProps & { readonly color: ColorField }): ReactElement {
  return color.kind === "palette" ? (
    <PaletteInput props={props} values={color.values} />
  ) : (
    <FreeInput props={props} />
  );
}
