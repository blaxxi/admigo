import { cn } from "cn";
import type { ReactElement } from "react";
import { useSettings } from "@/shared/config";
import { initials } from "@/shared/ui/identity";

export interface AppLogoProps {
  readonly size?: "sm" | "lg" | "xl";
}

const BOX = { sm: "size-5 rounded-sm", lg: "size-8 rounded-md", xl: "size-10 rounded-lg" } as const;
const LETTER = { sm: "text-2xs", lg: "text-sm", xl: "text-base" } as const;

export function AppLogo({ size = "sm" }: AppLogoProps): ReactElement {
  const { brand } = useSettings();
  if (brand.logoUrl !== undefined) {
    return <img src={brand.logoUrl} alt="" className={cn("shrink-0 object-contain", BOX[size])} />;
  }
  return (
    <span
      aria-hidden
      data-slot="workspace-mark"
      className={cn(
        "flex shrink-0 items-center justify-center bg-fill font-semibold text-text-strong shadow-edge",
        BOX[size],
        LETTER[size],
      )}
    >
      {initials(brand.name, 1)}
    </span>
  );
}
