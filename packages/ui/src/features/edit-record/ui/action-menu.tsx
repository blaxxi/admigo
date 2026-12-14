import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useLabel } from "@/shared/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import type { ActionGroup, PlacedAction } from "../model/placement";

interface GroupProps {
  readonly group: ActionGroup;
  readonly blocked: (item: PlacedAction) => boolean;
  readonly onPick: (item: PlacedAction) => void;
}

function GroupItems({ group, blocked, onPick }: GroupProps): ReactElement {
  const label = useLabel();
  const heading = group.items[0]?.action.menuHeading;
  const items = group.items.map((item) => (
    <DropdownMenuItem
      key={`${item.action.operationId}:${item.action.label}`}
      variant={item.action.destructive ? "destructive" : "default"}
      disabled={item.disabled || blocked(item)}
      onClick={() => onPick(item)}
    >
      <span className="min-w-0 flex-1">{label.operation(item.action)}</span>
      {item.action.hint === undefined ? null : (
        <DropdownMenuShortcut className="font-mono">{item.action.hint}</DropdownMenuShortcut>
      )}
    </DropdownMenuItem>
  ));
  return heading === undefined ? (
    <>{items}</>
  ) : (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{heading}</DropdownMenuLabel>
      {items}
    </DropdownMenuGroup>
  );
}

export function ActionMenuButton({
  variant,
  size = "sm",
  tabbable = true,
  disabled = false,
  ...props
}: GroupProps & {
  readonly variant: "default" | "outline" | "ghost" | "destructive";
  readonly size?: "sm" | "xs";
  readonly tabbable?: boolean;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant={variant}
            size={size}
            tabIndex={tabbable ? undefined : -1}
            disabled={disabled}
            data-slot="action-menu"
            onClick={(event) => event.stopPropagation()}
          />
        }
      >
        {props.group.menu}
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <GroupItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ActionSubmenu(props: GroupProps): ReactElement {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{props.group.menu}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-44">
        <GroupItems {...props} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
