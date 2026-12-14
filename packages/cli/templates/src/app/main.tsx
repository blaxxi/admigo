import "./strict-csp";
import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import "./theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { installation } from "../admin.config";
import { admin } from "./admin";
import { auth } from "./auth";
import { Layout } from "./layout";

await __ADMIGO_START_MOCKS__();

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element");

const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
if (import.meta.hot) import.meta.hot.data.root = root;

root.render(
  <StrictMode>
    <AdmigoApp
      admin={admin}
      auth={auth}
      brand={__ADMIGO_BRAND__}
      display={__ADMIGO_DISPLAY__}
      format={__ADMIGO_FORMAT__}
      colorScheme={installation.defaults.look as "switch" | "system" | "light" | "dark"}
      layout={Layout}
      i18n={{
        locale: installation.defaults.languages[0],
        currency: installation.defaults.currency,
      }}
    />
  </StrictMode>,
);
