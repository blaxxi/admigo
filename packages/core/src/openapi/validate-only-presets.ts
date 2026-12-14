import type { RestValidateOnly } from "./mapping-types.js";

export const VALIDATE_ONLY_PRESETS: Readonly<Record<string, RestValidateOnly>> = {
  precognition: {
    headers: { Precognition: "true" },
    fields: { header: "Precognition-Validate-Only" },
    confirm: { header: "Precognition-Success", value: "true" },
  },
};
