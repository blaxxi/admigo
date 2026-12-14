import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactElement } from "react";
import { whenIdle } from "@/shared/lib";

export interface LightboxImage {
  readonly src: string;
  readonly width?: number;
  readonly height?: number;
  readonly alt?: string;
}

export interface LightboxProps {
  readonly images: readonly LightboxImage[];
  readonly index: number | undefined;
  readonly onClose: () => void;
}

function loadView() {
  return import("./lightbox-view");
}

const LightboxView = lazy(async () => ({ default: (await loadView()).LightboxView }));

export function Lightbox(props: LightboxProps): ReactElement | null {
  const [opened, setOpened] = useState(props.index !== undefined);
  if (!opened && props.index !== undefined) setOpened(true);
  useEffect(() => (opened ? undefined : whenIdle(() => void loadView())), [opened]);
  if (!opened) return null;
  return (
    <Suspense fallback={null}>
      <LightboxView {...props} />
    </Suspense>
  );
}
