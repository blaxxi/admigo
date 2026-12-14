import { createAuth } from "@admigo/ui";
import { installation } from "../admin.config";
import { devFetch } from "./dev-request";

const baseUrl = import.meta.env.VITE_API_URL || installation.source.baseUrl;

export const auth = createAuth(__ADMIGO_AUTH_CONFIG__(baseUrl, devFetch));
