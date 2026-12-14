import { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import type { JsonViewProps } from "./json-editor";

const JsonEditor = lazy(async () => ({ default: (await import("./json-editor")).JsonEditor }));

const INDENT = 2;

function Plain({ value }: { readonly value: unknown }): ReactElement {
  return (
    <pre className="overflow-x-auto rounded-md bg-fill-subtle px-3 py-2 font-mono text-xs text-text">
      {typeof value === "string" ? value : JSON.stringify(value, null, INDENT)}
    </pre>
  );
}

export function JsonView(props: JsonViewProps): ReactElement {
  return (
    <Suspense fallback={<Plain value={props.value} />}>
      <JsonEditor {...props} />
    </Suspense>
  );
}
