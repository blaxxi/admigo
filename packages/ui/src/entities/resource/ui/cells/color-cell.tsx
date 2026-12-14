import type { FieldDef, ResourceDef } from "@admigo/core";
import { useTranslation } from "react-i18next";
import { useLabel } from "@/shared/i18n";
import { colorWords, swatchColor } from "../../model/color";

function useColorName(): (value: unknown) => string | undefined {
  const { t } = useTranslation();
  return (value) => {
    const words = colorWords(value);
    if (words === undefined) return undefined;
    if ("name" in words) {
      const { name } = words;
      return name === "gray" ? t(($) => $.form.color.gray) : t(($) => $.form.color.names[name]);
    }
    const hue = t(($) => $.form.color.hues[words.hue]);
    if (words.shade === "base") return hue;
    const lower = hue.toLocaleLowerCase();
    return words.shade === "light"
      ? t(($) => $.form.color.light, { hue: lower })
      : t(($) => $.form.color.dark, { hue: lower });
  };
}

export function ColorValue({
  def,
  field,
  value,
  named = false,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly named?: boolean;
}) {
  const label = useLabel();
  const colorName = useColorName();
  const words = field.type === "enum" || named ? undefined : colorName(value);
  const text =
    field.type === "enum"
      ? label.enumValue(def, field, typeof value === "number" ? value : String(value))
      : (words ?? String(value));
  return (
    <span
      data-slot="color-cell"
      title={words === undefined ? undefined : String(value)}
      className="flex min-w-0 items-center gap-1.5"
    >
      <span
        aria-hidden
        data-slot="color-swatch"
        className="size-3 shrink-0 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--text-strong)_16%,transparent)]"
        style={{ background: swatchColor(value) ?? "transparent" }}
      />
      <span className="truncate text-sm tabular-nums">{text}</span>
    </span>
  );
}
