import { AdminError } from "@admigo/core";
import {
  AlertCircleIcon,
  FileNotFoundIcon,
  GitCompareIcon,
  Login01Icon,
  ServerStack01Icon,
  SquareLockIcon,
  WifiDisconnected01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useParams } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "react-error-boundary";
import { useSession } from "@/shared/api";
import type { AdmigoMessages } from "@/shared/i18n";
import { ROUTE_PATHS } from "@/shared/config";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/ui/reui/alert";
import { Button, buttonVariants } from "@/shared/ui/shadcn/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/shadcn/empty";

type PageState =
  "network" | "server" | "forbidden" | "notFound" | "conflict" | "unauthorized" | "generic";
type State = PageState | "validation";

const STATE_BY_KIND = {
  validation: "validation",
  unauthorized: "unauthorized",
  forbidden: "forbidden",
  notFound: "notFound",
  conflict: "conflict",
  unsupported: "generic",
  server: "server",
  network: "network",
} as const satisfies Record<AdminError["kind"], State>;

type Text = ($: AdmigoMessages) => string;

const PAGE_STATES: Readonly<
  Record<
    PageState,
    { readonly icon: IconSvgElement; readonly title: Text; readonly description: Text }
  >
> = {
  network: {
    icon: WifiDisconnected01Icon,
    title: ($) => $.states.network.title,
    description: ($) => $.states.network.description,
  },
  server: {
    icon: ServerStack01Icon,
    title: ($) => $.states.server.title,
    description: ($) => $.states.server.description,
  },
  forbidden: {
    icon: SquareLockIcon,
    title: ($) => $.states.forbidden.title,
    description: ($) => $.states.forbidden.description,
  },
  notFound: {
    icon: FileNotFoundIcon,
    title: ($) => $.states.notFound.title,
    description: ($) => $.states.notFound.description,
  },
  conflict: {
    icon: GitCompareIcon,
    title: ($) => $.states.conflict.title,
    description: ($) => $.states.conflict.description,
  },
  unauthorized: {
    icon: Login01Icon,
    title: ($) => $.states.unauthorized.title,
    description: ($) => $.states.unauthorized.description,
  },
  generic: {
    icon: AlertCircleIcon,
    title: ($) => $.states.generic.title,
    description: ($) => $.states.generic.description,
  },
};

function stateOf(error: unknown): State {
  if (!(error instanceof AdminError) || !Object.hasOwn(STATE_BY_KIND, error.kind)) {
    return "generic";
  }
  return STATE_BY_KIND[error.kind];
}

interface StateCopy {
  readonly title?: string;
  readonly description?: string;
}

export interface ErrorStateProps {
  readonly error: unknown;
  readonly onRetry?: () => void;
  readonly level?: 1 | 2 | 3 | 4 | 5 | 6;
  readonly variant?: "page" | "alert";
  readonly messages?: Partial<Record<State | "default", StateCopy>>;
  readonly className?: string;
}

function BackToList(): ReactElement {
  const { t } = useTranslation();
  const { resource } = useParams({ strict: false });
  const className = buttonVariants({ variant: "outline" });
  const label = t(($) => $.states.notFound.action);
  return resource === undefined ? (
    <Link to={ROUTE_PATHS.home} className={className}>
      {label}
    </Link>
  ) : (
    <Link to={ROUTE_PATHS.list} params={{ resource }} className={className}>
      {label}
    </Link>
  );
}

function acts(state: PageState, retries: boolean, signsIn: boolean): boolean {
  if (state === "notFound") return true;
  if (state === "unauthorized") return signsIn;
  return retries && (state === "network" || state === "server" || state === "conflict");
}

function StateAction({
  state,
  onRetry,
  size = "default",
}: { readonly state: PageState; readonly size?: "default" | "sm" } & Pick<
  ErrorStateProps,
  "onRetry"
>): ReactNode {
  const { t } = useTranslation();
  const session = useSession();

  switch (state) {
    case "network":
    case "server":
      return onRetry === undefined ? null : (
        <Button variant="outline" size={size} onClick={onRetry}>
          {state === "network"
            ? t(($) => $.states.network.action)
            : t(($) => $.states.server.action)}
        </Button>
      );
    case "notFound":
      return <BackToList />;
    case "conflict":
      return onRetry === undefined ? null : (
        <Button variant="outline" size={size} onClick={onRetry}>
          {t(($) => $.states.conflict.action)}
        </Button>
      );
    case "unauthorized":
      return session.onUnauthorized === undefined ? null : (
        <Button size={size} onClick={session.onUnauthorized}>
          {t(($) => $.states.unauthorized.action)}
        </Button>
      );
    case "forbidden":
    case "generic":
      return null;
  }
}

export function ErrorState({
  error,
  onRetry,
  level = 2,
  variant = "page",
  messages,
  className,
}: ErrorStateProps): ReactElement {
  const { t } = useTranslation();
  const session = useSession();
  const state = stateOf(error);
  const own = { ...messages?.default, ...messages?.[state] };

  if (state === "validation") {
    return (
      <Alert
        variant="destructive"
        data-slot="error-state"
        data-variant="alert"
        className={className}
      >
        <HugeiconsIcon icon={AlertCircleIcon} />
        <AlertTitle>{own.title ?? t(($) => $.states.validation.title)}</AlertTitle>
        <AlertDescription>
          {own.description ?? t(($) => $.states.validation.description)}
        </AlertDescription>
      </Alert>
    );
  }

  const copy = PAGE_STATES[state];
  const title = own.title ?? t(copy.title);
  const description =
    own.description ??
    (own.title === undefined || variant === "page" ? t(copy.description) : undefined);
  if (variant === "alert") {
    const action = acts(state, onRetry !== undefined, session.onUnauthorized !== undefined) ? (
      <StateAction state={state} onRetry={onRetry} size="sm" />
    ) : null;
    return (
      <Alert
        variant="destructive"
        role="alert"
        data-slot="error-state"
        data-variant="alert"
        className={className}
      >
        <HugeiconsIcon icon={AlertCircleIcon} />
        <AlertTitle>{title}</AlertTitle>
        {description === undefined ? null : <AlertDescription>{description}</AlertDescription>}
        {action === null ? null : <AlertAction>{action}</AlertAction>}
      </Alert>
    );
  }
  return (
    <Empty data-slot="error-state" data-variant="page" className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={copy.icon} />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={level}>
          {title}
        </EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <StateAction state={state} onRetry={onRetry} />
      </EmptyContent>
    </Empty>
  );
}

export function Contained({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <ErrorBoundary fallbackRender={({ error }) => <ErrorState error={error} variant="alert" />}>
      {children}
    </ErrorBoundary>
  );
}
