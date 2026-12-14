import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import "./theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { admin } from "./admin";
import { Operations } from "./home";
import { Layout } from "./layout";
import { auth } from "./session";
import { SignIn } from "./sign-in";
import { statuses } from "./statuses";

const BRAND = { name: "Fleetwatch", logoUrl: "/favicon.svg" };
const DISPLAY = {
  statuses,
  attention: { trips: "delayed", incidents: "serious" },
  board: { trips: "status" },
  navigation: [
    { label: "Operations", items: ["trips", "shipments", "stops", "incidents"] },
    { label: "Fleet", items: ["vehicles", "drivers", "maintenanceEvents", "telemetryPoints"] },
    { label: "Network", items: ["routes", "depots", "regions"] },
  ],
};
const I18N = {
  overrides: {
    en: {
      app: {
        resources: {
          trips: { label_one: "Trip" },
          shipments: { label_one: "Shipment" },
          stops: { label_one: "Stop" },
          incidents: { label_one: "Incident" },
          vehicles: { label_one: "Vehicle" },
          drivers: { label_one: "Driver" },
          maintenanceEvents: {
            label_one: "Maintenance event",
            label_inline: "maintenance events",
          },
          telemetryPoints: { label_one: "Telemetry point" },
          routes: { label_one: "Route" },
          depots: { label_one: "Depot" },
          regions: { label_one: "Region" },
        },
      },
    },
  },
};

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
if (import.meta.hot) import.meta.hot.data.root = root;

root.render(
  <StrictMode>
    <AdmigoApp
      admin={admin}
      brand={BRAND}
      layout={Layout}
      display={DISPLAY}
      home={Operations}
      document={{ suffix: true }}
      i18n={I18N}
      auth={auth}
      signIn={SignIn}
    />
  </StrictMode>,
);
