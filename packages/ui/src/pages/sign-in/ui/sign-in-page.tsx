import { useNavigate, useSearch } from "@tanstack/react-router";
import { createElement, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import { safeReturnTo } from "@/features/sign-in";
import type { SignInPanelProps } from "@/features/sign-in";
import { REDIRECT_PARAM, titled, useSettings } from "@/shared/config";
import { useDocumentHead } from "@/shared/lib";
import { BrandedScreen } from "@/shared/ui/brand";
import { BackdropLayout, BareLayout, CenteredLayout, PickerLayout, SplitLayout } from "./layouts";
import type { SignInImage, SignInLockup } from "./layouts";

const ADMIGO = "Admigo";

export interface SignInScreenOptions extends Pick<
  SignInPanelProps,
  "title" | "description" | "fields" | "renderProvider"
> {
  readonly className?: string;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly lockup?: SignInLockup;
}

export type SignInScreenProps = SignInScreenOptions &
  (
    | { readonly layout?: "centered" | "picker" | "bare" }
    | {
        readonly layout: "split";
        readonly tagline?: string;
        readonly image?: SignInImage;
        readonly panel?: ReactNode;
      }
    | {
        readonly layout: "backdrop";
        readonly image?: SignInImage;
        readonly background?: ReactNode;
      }
  );

export function useAuthDocumentTitle(anonymous = false): void {
  const { t } = useTranslation();
  const { brand, title } = useSettings();
  const page = t(($) => $.auth.signIn.documentTitle);
  const parts = [page, brand.name, ...(title.suffix ? [ADMIGO] : [])];
  useDocumentHead(
    anonymous
      ? page
      : title.template === undefined
        ? parts.join(title.separator)
        : titled(title, page, brand.name),
    title.favicon,
  );
}

function useLeaveWhenSignedIn(): boolean {
  const { status } = useSession();
  const navigate = useNavigate();
  const search: Readonly<Record<string, unknown>> = useSearch({ strict: false });
  const returnTo = safeReturnTo(search[REDIRECT_PARAM]);
  const signedIn = status.kind === "signedIn" || status.kind === "expired";
  useEffect(() => {
    if (signedIn) void navigate({ href: returnTo, replace: true });
  }, [signedIn, navigate, returnTo]);
  return signedIn;
}

function Layout(props: SignInScreenProps): ReactElement {
  const frame = {
    className: props.className,
    header: props.header,
    footer: props.footer,
    lockup: props.lockup,
    panel: {
      title: props.title,
      description: props.description,
      fields: props.fields,
      renderProvider: props.renderProvider,
    },
  };
  switch (props.layout) {
    case undefined:
    case "centered":
      return <CenteredLayout {...frame} />;
    case "picker":
      return <PickerLayout {...frame} />;
    case "bare":
      return <BareLayout {...frame} />;
    case "split":
      return (
        <SplitLayout {...frame} tagline={props.tagline} image={props.image} brand={props.panel} />
      );
    case "backdrop":
      return <BackdropLayout {...frame} image={props.image} background={props.background} />;
  }
}

export function SignInScreen(props: SignInScreenProps): ReactElement {
  useAuthDocumentTitle(props.layout === "bare");
  const signedIn = useLeaveWhenSignedIn();
  if (signedIn) return <BrandedScreen>{null}</BrandedScreen>;
  return <Layout {...props} />;
}

export function SignInPage(): ReactElement {
  const { signIn } = useSettings();
  return signIn === undefined ? <SignInScreen /> : createElement(signIn);
}
