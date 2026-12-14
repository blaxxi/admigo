import { useRouterState } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn";
import { optionsOf, passwordOf } from "../model/options";
import { SignInMethods } from "./sign-in-methods";

export function ReauthDialog(): ReactElement {
  const { t } = useTranslation();
  const { status, user, method, signOut } = useSession();
  const identifier =
    passwordOf(optionsOf(method))?.identifier === "email" ? user?.email : undefined;
  const href = useRouterState({ select: (state) => state.location.href });
  return (
    <Dialog open={status.kind === "expired"} disablePointerDismissal>
      <DialogContent showCloseButton={false} data-slot="reauth-dialog" className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t(($) => $.auth.reauth.title)}</DialogTitle>
          <DialogDescription>{t(($) => $.auth.reauth.description)}</DialogDescription>
        </DialogHeader>
        <SignInMethods
          returnTo={href}
          dialog={{
            identifier,
            actions: (
              <Button type="button" variant="ghost" onClick={() => void signOut()}>
                {t(($) => $.auth.reauth.signOut)}
              </Button>
            ),
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
