import type { ReactElement, ReactNode } from "react";
import { useSettings } from "@/shared/config";
import { AppLogo } from "./app-logo";
import { Attribution } from "./attribution";
import { BrandName } from "./brand-name";
import { Texture } from "./texture";

export interface BrandedScreenProps {
  readonly children: ReactNode;
}

export function BrandedScreen({ children }: BrandedScreenProps): ReactElement {
  const { attribution } = useSettings();
  return (
    <div
      data-slot="branded-screen"
      className="relative isolate flex min-h-app flex-col items-center bg-canvas px-4 py-10 text-text"
    >
      <Texture />
      <main className="my-auto flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center justify-center gap-2.5">
          <AppLogo size="lg" />
          <BrandName className="text-lg" />
        </div>
        {children}
      </main>
      {attribution ? (
        <footer className="mt-10 flex justify-center">
          <Attribution />
        </footer>
      ) : null}
    </div>
  );
}
