import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { CopyButton as CopyIcon } from "@/shared/ui/identity";

export interface CopyButtonProps {
  readonly value: string;
  readonly label?: string;
  readonly className?: string;
}

export function CopyButton({ value, label, className }: CopyButtonProps): ReactElement {
  const { t } = useTranslation();
  return (
    <CopyIcon
      value={value}
      label={label ?? t(($) => $.cells.copy, { value })}
      copiedLabel={t(($) => $.cells.copied)}
      {...(className === undefined ? {} : { className })}
    />
  );
}
