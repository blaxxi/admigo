import { lazyRouteComponent } from "@tanstack/react-router";

export const RecordFormPage = lazyRouteComponent(
  () => import("./record-form-page"),
  "RecordFormPage",
);
