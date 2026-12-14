import { SecurityLockIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createElement, lazy, Suspense } from "react";
import type { ComponentType, LazyExoticComponent, ReactElement } from "react";

type ColorMark = ComponentType<{ readonly className?: string }>;
type MonoMark = ComponentType<{ readonly className?: string; readonly variant?: "mono" }>;

const MARK = "size-4 shrink-0 text-text-strong";

type Mark =
  | { readonly color: () => Promise<{ readonly default: ColorMark }> }
  | { readonly mono: () => Promise<{ readonly default: MonoMark }> };

const PROVIDERS: Readonly<Record<string, Mark>> = {
  apple: { mono: () => import("@thesvg/react/apple") },
  atlassian: { color: () => import("@thesvg/react/atlassian") },
  auth0: { mono: () => import("@thesvg/react/auth0") },
  authentik: { color: () => import("@thesvg/react/authentik") },
  azure: { color: () => import("@thesvg/react/microsoft") },
  bitbucket: { color: () => import("@thesvg/react/bitbucket") },
  clerk: { mono: () => import("@thesvg/react/clerk") },
  cognito: { color: () => import("@thesvg/react/aws-amazon-cognito") },
  discord: { color: () => import("@thesvg/react/discord") },
  entra: { color: () => import("@thesvg/react/microsoft") },
  facebook: { color: () => import("@thesvg/react/facebook") },
  github: { mono: () => import("@thesvg/react/github") },
  gitlab: { color: () => import("@thesvg/react/gitlab") },
  google: { color: () => import("@thesvg/react/google") },
  keycloak: { color: () => import("@thesvg/react/keycloak") },
  linkedin: { color: () => import("@thesvg/react/linkedin") },
  microsoft: { color: () => import("@thesvg/react/microsoft") },
  okta: { mono: () => import("@thesvg/react/okta") },
  onelogin: { color: () => import("@thesvg/react/onelogin") },
  salesforce: { color: () => import("@thesvg/react/salesforce") },
  slack: { color: () => import("@thesvg/react/slack") },
  supabase: { color: () => import("@thesvg/react/supabase") },
  twitter: { mono: () => import("@thesvg/react/x") },
  x: { mono: () => import("@thesvg/react/x") },
};

const loaded = new Map<string, LazyExoticComponent<ComponentType>>();

function markOf(provider: string | undefined): LazyExoticComponent<ComponentType> | undefined {
  if (provider === undefined) return undefined;
  const words = provider.toLowerCase().split(/[^a-z0-9]+/u);
  const key = words.find((word) => Object.hasOwn(PROVIDERS, word));
  const found = key === undefined ? undefined : PROVIDERS[key];
  if (key === undefined || found === undefined) return undefined;
  const mark =
    loaded.get(key) ??
    lazy(async () => {
      if ("mono" in found) {
        const { default: Icon } = await found.mono();
        return { default: () => <Icon variant="mono" className={MARK} /> };
      }
      const { default: Icon } = await found.color();
      return { default: () => <Icon className={MARK} /> };
    });
  loaded.set(key, mark);
  return mark;
}

export interface ProviderMarkProps {
  readonly provider?: string;
}

export function ProviderMark({ provider }: ProviderMarkProps): ReactElement {
  const mark = markOf(provider);
  return (
    <span aria-hidden data-slot="provider-mark" className="flex size-4 items-center justify-center">
      {mark === undefined ? (
        <HugeiconsIcon icon={SecurityLockIcon} strokeWidth={1.5} className="size-4 text-icon" />
      ) : (
        <Suspense fallback={null}>{createElement(mark)}</Suspense>
      )}
    </span>
  );
}
