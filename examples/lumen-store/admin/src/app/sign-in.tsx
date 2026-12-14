import { SignInScreen } from "@admigo/ui";

export function SignIn() {
    return (
        <SignInScreen
            layout="split"
            tagline="Orders, products and customers of Lumen Store, in one place."
            image={{ src: "/sign-in.webp", dark: "/sign-in-dark.webp", alt: "" }}
        />
    );
}
