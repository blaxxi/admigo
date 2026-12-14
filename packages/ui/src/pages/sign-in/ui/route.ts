import { lazyRouteComponent } from "@tanstack/react-router";

export const SignInPage = lazyRouteComponent(() => import("./sign-in-page"), "SignInPage");
export const SignInCallbackPage = lazyRouteComponent(
  () => import("./sign-in-callback-page"),
  "SignInCallbackPage",
);
