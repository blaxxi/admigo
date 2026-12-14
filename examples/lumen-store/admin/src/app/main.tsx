import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import "./theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { admin } from "./admin";
import { auth } from "./session";
import { settings } from "./settings";
import { SignIn } from "./sign-in";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

if (import.meta.env.DEV && import.meta.env.VITE_LUMEN_AUTO_SIGN_IN === "true") {
    const { signInForAutomation } = await import("./automation-sign-in");
    await signInForAutomation().catch((error: unknown) => {
        console.warn("Automatic sign-in failed; showing the sign-in screen.", error);
    });
}

const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
if (import.meta.hot) import.meta.hot.data.root = root;

root.render(
    <StrictMode>
        <AdmigoApp admin={admin} {...settings} auth={auth} signIn={SignIn} />
    </StrictMode>,
);
