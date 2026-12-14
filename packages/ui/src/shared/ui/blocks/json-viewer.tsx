import type { ReactElement } from "react";
import { JsonView } from "../rich/json-view";

export interface JsonViewerProps {
  readonly value: unknown;
  readonly label: string;
  readonly className?: string;
}

export function JsonViewer({ value, label, className }: JsonViewerProps): ReactElement {
  return (
    <div data-slot="json-viewer" className={className}>
      <JsonView value={value} label={label} />
    </div>
  );
}
