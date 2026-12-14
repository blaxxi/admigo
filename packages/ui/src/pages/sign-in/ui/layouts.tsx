import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { SignInPanel } from "@/features/sign-in";
import type { SignInPanelProps } from "@/features/sign-in";
import { useSettings } from "@/shared/config";
import { AppLogo, Attribution, BrandName, Texture } from "@/shared/ui/brand";

export interface SignInImage {
  readonly src: string;
  readonly dark?: string;
  readonly alt?: string;
}

const CARD = "w-full rounded-xl border border-border bg-card p-4 shadow-panel";

export type SignInLockup = "stacked" | "inline";

function InlineName({ name, caption }: { readonly name: string; readonly caption: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5 text-base">
      <span className="truncate font-semibold text-text-strong">{name}</span>
      <span aria-hidden className="text-text-tertiary">
        /
      </span>
      <span data-slot="brand-caption" className="truncate text-text-secondary">
        {caption}
      </span>
    </span>
  );
}

function Lockup({ lockup = "stacked" }: { readonly lockup?: SignInLockup }): ReactElement {
  const { brand } = useSettings();
  return (
    <div data-slot="sign-in-lockup" className="flex min-w-0 items-center gap-2">
      <AppLogo size="lg" />
      {lockup === "inline" && brand.caption !== undefined ? (
        <InlineName name={brand.name} caption={brand.caption} />
      ) : (
        <BrandName className="text-base" />
      )}
    </div>
  );
}

function Mark({ lockup }: { readonly lockup?: SignInLockup | undefined }): ReactElement {
  const { brand } = useSettings();
  return brand.caption === undefined ? (
    <AppLogo size="xl" />
  ) : (
    <Lockup {...(lockup === undefined ? {} : { lockup })} />
  );
}

export interface FrameProps {
  readonly className?: string;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly lockup?: SignInLockup | undefined;
  readonly panel: Pick<SignInPanelProps, "title" | "description" | "fields" | "renderProvider">;
}

function Footer({
  children,
  className,
}: {
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactNode {
  const { attribution } = useSettings();
  if (!attribution && children === undefined) return null;
  return (
    <footer
      data-slot="sign-in-footer"
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-text-secondary",
        className,
      )}
    >
      {children}
      {attribution ? <Attribution /> : null}
    </footer>
  );
}

function Picture({
  image,
  className,
}: {
  readonly image: SignInImage;
  readonly className: string;
}): ReactElement {
  const alt = image.alt ?? "";
  if (image.dark === undefined) return <img src={image.src} alt={alt} className={className} />;
  return (
    <>
      <img src={image.src} alt={alt} className={cn(className, "dark:hidden")} />
      <img src={image.dark} alt={alt} className={cn(className, "hidden dark:block")} />
    </>
  );
}

export function CenteredLayout({
  className,
  header,
  footer,
  lockup,
  panel,
}: FrameProps): ReactElement {
  return (
    <div
      data-slot="sign-in-screen"
      data-layout="centered"
      className={cn(
        "relative isolate flex min-h-app flex-col items-center bg-canvas px-4 py-10 text-text",
        className,
      )}
    >
      <Texture />
      <main className="my-auto flex w-full max-w-sm flex-col">
        <div data-slot="sign-in-card" className={cn(CARD, "flex flex-col gap-5")}>
          <div data-slot="sign-in-header">{header ?? <Mark lockup={lockup} />}</div>
          <SignInPanel {...panel} align="start" />
        </div>
      </main>
      <Footer className="mt-10">{footer}</Footer>
    </div>
  );
}

export function BareLayout({ className, footer, panel }: FrameProps): ReactElement {
  return (
    <div
      data-slot="sign-in-screen"
      data-layout="bare"
      className={cn(
        "flex min-h-app flex-col items-center justify-center bg-canvas px-4 py-10 text-text",
        className,
      )}
    >
      <main className="flex w-full max-w-sm flex-col">
        <div data-slot="sign-in-card" className={CARD}>
          <SignInPanel {...panel} align="start" heading={false} />
        </div>
      </main>
      {footer === undefined ? null : (
        <footer data-slot="sign-in-footer" className="mt-10 text-xs text-text-secondary">
          {footer}
        </footer>
      )}
    </div>
  );
}

export function PickerLayout({
  className,
  header,
  footer,
  lockup,
  panel,
}: FrameProps): ReactElement {
  return (
    <div
      data-slot="sign-in-screen"
      data-layout="picker"
      className={cn(
        "relative isolate flex min-h-app flex-col items-center bg-background px-4 py-10 text-text",
        className,
      )}
    >
      <Texture fade="edge" />
      <main className="my-auto flex w-full max-w-xs flex-col items-center gap-6">
        <div data-slot="sign-in-header">{header ?? <Mark lockup={lockup} />}</div>
        <SignInPanel {...panel} flow="picker" />
      </main>
      <Footer className="mt-10">{footer}</Footer>
    </div>
  );
}

export function SplitLayout({
  className,
  header,
  footer,
  lockup,
  panel,
  tagline,
  image,
  brand,
}: FrameProps & {
  readonly tagline?: string;
  readonly image?: SignInImage;
  readonly brand?: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot="sign-in-screen"
      data-layout="split"
      className={cn("grid min-h-app bg-background text-text lg:grid-cols-2", className)}
    >
      <div className="flex min-w-0 flex-col gap-10 px-4 py-6 sm:px-10">
        <header data-slot="sign-in-header">
          {header ?? <Lockup {...(lockup === undefined ? {} : { lockup })} />}
        </header>
        <main className="my-auto flex w-full max-w-sm flex-col self-center">
          <SignInPanel {...panel} align="start" />
        </main>
        <Footer className="lg:-ms-2 lg:justify-start">{footer}</Footer>
      </div>
      <aside
        data-slot="sign-in-brand"
        className="relative isolate hidden min-w-0 flex-col gap-10 overflow-hidden border-s border-border bg-canvas pt-12 ps-12 lg:flex"
      >
        <Texture fade="edge" />
        {brand ?? (
          <>
            {tagline === undefined ? null : (
              <p className="max-w-md pe-12 text-xl font-semibold text-balance text-text-strong">
                {tagline}
              </p>
            )}
            {image === undefined ? null : (
              <div className="me-12 mb-12 mt-auto flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card p-3 shadow-panel">
                <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-border-subtle">
                  <Picture
                    image={image}
                    className="absolute inset-0 size-full object-cover object-left-top"
                  />
                </div>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

export function BackdropLayout({
  className,
  header,
  footer,
  lockup,
  panel,
  image,
  background,
}: FrameProps & {
  readonly image?: SignInImage;
  readonly background?: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot="sign-in-screen"
      data-layout="backdrop"
      className={cn(
        "relative isolate flex min-h-app flex-col items-center bg-canvas px-4 py-6 text-text",
        className,
      )}
    >
      <div data-slot="sign-in-background" className="absolute inset-0 -z-10">
        {background ??
          (image === undefined ? (
            <Texture fade="edge" />
          ) : (
            <Picture image={image} className="size-full object-cover" />
          ))}
      </div>
      <header data-slot="sign-in-header" className="flex w-full">
        {header ?? (
          <div className="rounded-lg border border-border bg-card py-1 ps-1 pe-2.5 shadow-edge">
            <Lockup {...(lockup === undefined ? {} : { lockup })} />
          </div>
        )}
      </header>
      <main className="my-auto flex w-full max-w-sm flex-col py-10">
        <div data-slot="sign-in-card" className={cn(CARD, "shadow-dialog")}>
          <SignInPanel {...panel} align="start" />
        </div>
      </main>
      <Footer className="rounded-lg border border-border bg-card px-2 py-0.5 shadow-edge">
        {footer}
      </Footer>
    </div>
  );
}
