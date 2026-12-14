import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import { safeReturnTo } from "@/features/sign-in";
import { handOffToOpener } from "@/shared/auth";
import { ROUTE_PATHS } from "@/shared/config";
import { BrandedScreen } from "@/shared/ui/brand";
import {
  buttonVariants,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Spinner,
} from "@/shared/ui/shadcn";
import { useAuthDocumentTitle } from "./sign-in-page";

export function SignInCallbackPage(): ReactElement {
  const { t } = useTranslation();
  const { completeSignIn } = useSession();
  const navigate = useNavigate();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  useAuthDocumentTitle();

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(router.history.location.href, window.location.origin).href;
    if (handOffToOpener(url)) return;
    completeSignIn(url).then(
      (returnTo) => navigate({ href: safeReturnTo(returnTo), replace: true }),
      () => setFailed(true),
    );
  }, [completeSignIn, navigate, router]);

  return (
    <BrandedScreen>
      {failed ? (
        <Empty className="rounded-lg border border-border bg-card p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={1.5} />
            </EmptyMedia>
            <EmptyTitle role="heading" aria-level={1}>
              {t(($) => $.auth.callback.failedTitle)}
            </EmptyTitle>
            <EmptyDescription>{t(($) => $.auth.callback.failedDescription)}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to={ROUTE_PATHS.signIn}
              replace
              className={buttonVariants({ variant: "outline" })}
            >
              {t(($) => $.auth.callback.retry)}
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <p
          role="status"
          aria-busy
          className="flex items-center justify-center gap-2 text-sm text-text-secondary"
        >
          <Spinner aria-hidden />
          {t(($) => $.auth.callback.pending)}
        </p>
      )}
    </BrandedScreen>
  );
}
