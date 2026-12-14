import type { ResourceDef } from "@admigo/core";
import { Database01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { isValidElement, useMemo } from "react";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { resourceIcons } from "../model/icons";

export function ResourceIcon({
  def,
  className,
}: {
  readonly def: ResourceDef;
  readonly className?: string;
}): ReactElement {
  const admin = useAdmin();
  const { icons } = useSettings();
  const assigned = useMemo(
    () =>
      resourceIcons(
        admin.resources.map((resource) => resource.def),
        icons,
      ),
    [admin, icons],
  );
  const own = icons[def.name];
  if (isValidElement(own))
    return (
      <span
        aria-hidden
        data-slot="resource-icon"
        className={cn("flex items-center justify-center [&>svg]:size-full", className)}
      >
        {own}
      </span>
    );
  return (
    <HugeiconsIcon
      icon={assigned.get(def.name) ?? Database01Icon}
      strokeWidth={1.5}
      className={className}
    />
  );
}
