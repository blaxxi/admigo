import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactElement, ReactNode } from "react";

const features = () => import("./motion-features").then((module) => module.domMax);

export function MotionProvider({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
