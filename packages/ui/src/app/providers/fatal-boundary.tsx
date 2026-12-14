import { ErrorBoundary } from "react-error-boundary";
import type { FallbackProps } from "react-error-boundary";
import type { ReactElement, ReactNode } from "react";
import { messageOf } from "@/shared/lib";

const STARTUP_FAILED = "Admigo couldn’t start";

function StartupError({ error }: FallbackProps): ReactElement {
  return (
    <div role="alert" className="mx-auto flex max-w-2xl flex-col gap-3 p-6">
      <h1 className="text-base font-semibold">{STARTUP_FAILED}</h1>
      <pre className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
        {messageOf(error)}
      </pre>
    </div>
  );
}

export function FatalBoundary({ children }: { readonly children: ReactNode }): ReactElement {
  return <ErrorBoundary FallbackComponent={StartupError}>{children}</ErrorBoundary>;
}
