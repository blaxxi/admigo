import type { ConfigOverrides, ResourceDef } from "@admigo/core";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { generated } from "./admin.generated";

export const installation = __ADMIGO_INSTALLATION__;
export const overrides: ConfigOverrides = __ADMIGO_OVERRIDES__;
export const restOptions = {
  mapping: __ADMIGO_MAPPING__,
  resources:
    "collection" in installation.source && installation.source.collection === "array"
      ? Object.fromEntries(
          generated.resources.map((resource: ResourceDef) => [
            resource.name,
            {
              total: false,
              search: false,
              filterOps: [],
              list(body: unknown) {
                if (!Array.isArray(body)) throw new Error("Expected an array response");
                return { items: body };
              },
            },
          ]),
        )
      : {},
} satisfies RestAdapterOptions;
