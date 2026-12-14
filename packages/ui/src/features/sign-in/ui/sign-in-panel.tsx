import { cn } from "cn";
import { useId } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import type { SignInOption } from "@/shared/auth";
import { optionsOf } from "../model/options";
import { useReturnTo } from "../model/redirect";
import { PanelHeading } from "./parts";
import type { SignInHeadingProps } from "./parts";
import { SignInMethods } from "./sign-in-methods";
import { SignInPicker } from "./sign-in-picker";
import { SignInSlotsProvider } from "./slots";
import type { SignInSlots } from "./slots";

export interface SignInPanelProps extends SignInSlots {
  readonly flow?: "form" | "picker";
  readonly align?: "center" | "start";
  readonly title?: string;
  readonly description?: string;
  readonly className?: string;
  readonly heading?: boolean;
}

function useFormLead(options: readonly SignInOption[]): string {
  const { t } = useTranslation();
  const [only] = options;
  if (options.length !== 1 || only === undefined) return t(($) => $.auth.signIn.lead.choice);
  switch (only.kind) {
    case "password":
      return only.identifier === "email"
        ? t(($) => $.auth.signIn.lead.email)
        : t(($) => $.auth.signIn.lead.username);
    case "apiKey":
      return t(($) => $.auth.signIn.lead.apiKey);
    case "redirect":
      return only.provider === undefined
        ? t(($) => $.auth.signIn.lead.sso)
        : t(($) => $.auth.signIn.lead.provider, { provider: only.provider });
  }
}

export function SignInHeading(props: SignInHeadingProps): ReactElement {
  const { method } = useSession();
  return <PanelHeading {...props} lead={useFormLead(optionsOf(method))} />;
}

export function SignInPanel({
  flow = "form",
  align = "center",
  title,
  description,
  className,
  fields,
  renderProvider,
  heading: headed = true,
}: SignInPanelProps): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const returnTo = useReturnTo();
  const heading = {
    align,
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
  };
  return (
    <SignInSlotsProvider value={{ fields, renderProvider }}>
      <section
        data-slot="sign-in-panel"
        {...(headed
          ? { "aria-labelledby": id }
          : { "aria-label": t(($) => $.auth.signIn.documentTitle) })}
        className={cn("flex w-full flex-col gap-6", className)}
      >
        {flow === "picker" ? (
          <SignInPicker returnTo={returnTo} headingId={id} heading={heading} />
        ) : (
          <>
            {headed ? <SignInHeading {...heading} id={id} /> : null}
            <SignInMethods returnTo={returnTo} />
          </>
        )}
      </section>
    </SignInSlotsProvider>
  );
}
