import { Children, Fragment, isValidElement } from "react";
import type { Key, ReactElement, ReactNode } from "react";

export interface SeparatedProps {
  readonly children: ReactNode;
}

function present(part: ReactNode): boolean {
  return part !== "" && part !== null && part !== undefined && typeof part !== "boolean";
}

export function childKey(child: ReactNode, index: number): Key {
  return isValidElement(child) && child.key !== null ? child.key : index;
}

export function Separated({ children }: SeparatedProps): ReactElement {
  const parts = Children.toArray(children).filter(present);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={childKey(part, index)}>
          {index === 0 ? null : (
            <span aria-hidden data-slot="part-separator">
              ·
            </span>
          )}
          {part}
        </Fragment>
      ))}
    </>
  );
}
