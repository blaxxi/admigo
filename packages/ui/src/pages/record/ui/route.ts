import { lazyRouteComponent } from "@tanstack/react-router";

export const RecordPage = lazyRouteComponent(() => import("./record-page"), "RecordPage");
