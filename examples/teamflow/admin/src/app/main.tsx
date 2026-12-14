import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import "./theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { admin, tenant } from "./admin";
import { MyWork } from "./home";
import { Insights } from "./insights";
import { Layout } from "./layout";
import { marks } from "./marks";
import { auth } from "./session";
import { SignIn } from "./sign-in";
import { statuses } from "./statuses";

const BRAND = { name: "Teamflow", logoUrl: "/favicon.svg" };
const DISPLAY = {
  statuses,
  marks,
  avatars: { fallback: "illustration" as const },
  attention: { tasks: "urgent" },
  board: { tasks: "status" },
};
const I18N = {
  overrides: {
    en: {
      app: {
        resources: {
          tasks: { label_one: "Task" },
          projects: { label_one: "Project" },
          memberships: { label_one: "Member" },
          invitations: { label_one: "Invitation" },
          labels: { label_one: "Label" },
          comments: { label_one: "Comment" },
          activity_log: { label_one: "Event" },
          organizations: { label_one: "Organization" },
          profiles: { label_one: "Person" },
        },
      },
    },
  },
};

const PAGES = [
  {
    path: "/insights",
    label: "Insights",
    element: <Insights />,
  },
] as const;

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

if (import.meta.env.DEV && import.meta.env.VITE_TEAMFLOW_AUTO_SIGN_IN === "true") {
  const { signInForAutomation } = await import("./automation-sign-in");
  await signInForAutomation(
    auth,
    import.meta.env.VITE_TEAMFLOW_DEV_EMAIL,
    import.meta.env.VITE_TEAMFLOW_DEV_PASSWORD,
  ).catch((error: unknown) => {
    console.warn("Automatic sign-in failed; showing the sign-in screen.", error);
  });
}

const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
if (import.meta.hot) import.meta.hot.data.root = root;

root.render(
  <StrictMode>
    <AdmigoApp
      admin={admin}
      brand={BRAND}
      layout={Layout}
      display={DISPLAY}
      home={MyWork}
      pages={PAGES}
      document={{ suffix: true }}
      i18n={I18N}
      auth={auth}
      signIn={SignIn}
      tenant={tenant}
    />
  </StrictMode>,
);
