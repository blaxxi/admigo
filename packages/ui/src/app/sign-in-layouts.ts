export interface SignInLayoutChoice {
  readonly id: "centered" | "split" | "backdrop" | "picker" | "bare";
  readonly label: string;
  readonly summary: string;
  readonly file: "src/app/sign-in.tsx";
  readonly source: string;
}

function composition(element: string): string {
  return [
    'import { SignInScreen } from "@admigo/ui";',
    "",
    "export function SignIn() {",
    `  return ${element};`,
    "}",
    "",
  ].join("\n");
}

const FILE = "src/app/sign-in.tsx";

export const SIGN_IN_LAYOUTS: readonly SignInLayoutChoice[] = [
  {
    id: "centered",
    label: "Centered card",
    summary: "One card with the app logo on a quiet dotted canvas. Fits any app.",
    file: FILE,
    source: composition('<SignInScreen layout="centered" />'),
  },
  {
    id: "split",
    label: "Split with brand panel",
    summary:
      "Form on one side, a brand panel with a short line and an optional product screenshot on the other; the panel hides on phones.",
    file: FILE,
    source: composition(
      '<SignInScreen\n      layout="split"\n      tagline="Everything your team runs, in one place."\n      image={{ src: "/sign-in.png", dark: "/sign-in-dark.png", alt: "" }}\n    />',
    ),
  },
  {
    id: "backdrop",
    label: "Full-bleed background",
    summary:
      "A floating card over a full-screen image of your choice, with a dotted canvas when no image is set.",
    file: FILE,
    source: composition(
      '<SignInScreen layout="backdrop" image={{ src: "/sign-in-background.svg", alt: "" }} />',
    ),
  },
  {
    id: "picker",
    label: "Method picker",
    summary:
      "Every sign-in method as a button first, then the chosen one; email asks for the address before the password.",
    file: FILE,
    source: composition('<SignInScreen layout="picker" />'),
  },
  {
    id: "bare",
    label: "Form only",
    summary:
      "Nothing but the form: no logo, heading or name, and the tab reads Sign in. For admins that must not say what they are.",
    file: FILE,
    source: composition('<SignInScreen layout="bare" />'),
  },
];
