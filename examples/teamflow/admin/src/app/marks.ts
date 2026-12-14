import Github from "@thesvg/react/github";
import Linkedin from "@thesvg/react/linkedin";
import X from "@thesvg/react/x";
import { createElement } from "react";
import type { AdmigoAppProps } from "@admigo/ui";

type Marks = NonNullable<NonNullable<AdmigoAppProps["display"]>["marks"]>;

function LinkedinMark(props: { readonly className?: string; readonly "aria-hidden"?: boolean }) {
  return createElement(Linkedin, props);
}

export const marks = {
  "profiles.socials.network": {
    linkedin: { icon: LinkedinMark },
    github: { icon: Github, light: "mono", dark: "mono" },
    x: { icon: X, light: "mono", dark: "mono" },
  },
} as const satisfies Marks;
