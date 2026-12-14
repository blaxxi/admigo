import { SignInScreen } from "@admigo/ui";

export function SignIn() {
  return (
    <SignInScreen
      layout="backdrop"
      image={{ src: "/sign-in-map.svg", dark: "/sign-in-map-dark.svg", alt: "" }}
    />
  );
}
