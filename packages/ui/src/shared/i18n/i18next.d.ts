import type { AdmigoMessages, AppMessages } from "./messages";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "admigo";
    resources: { admigo: AdmigoMessages; app: AppMessages };
    enableSelector: true;
  }
}
