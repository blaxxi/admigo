import type { Rule } from "./rule.js";

export interface StaticOption {
  readonly value: string | number;
  readonly label: string;
}

export interface RemoteOptionLoading {
  readonly search?: boolean;
  readonly preload?: boolean;
  readonly disabledWhen?: Rule;
  readonly hiddenWhen?: Rule;
  readonly preselectWhen?: Rule;
  readonly preselect?: "first";
  readonly imageField?: string;
  readonly descriptionField?: string;
}

export interface OptionPaging {
  readonly param?: string;
  readonly perPage?: number;
  readonly perPageParam?: string;
  readonly lastPage?: string;
  readonly total?: string;
  readonly mode?: "more" | "pages";
  readonly previous?: string;
  readonly next?: string;
}

type OneOrMore<T> = T | readonly T[];

export type OptionSource =
  | {
      readonly kind: "static";
      readonly options: readonly StaticOption[];
      readonly disabledWhen?: Rule;
      readonly hiddenWhen?: Rule;
    }
  | ({
      readonly kind: "resource";
      readonly resource: string;
      readonly valueField?: string;
      readonly labelField: string;
      readonly dependsOn?: OneOrMore<{
        readonly field: string;
        readonly filterField: string;
        readonly optional?: boolean;
      }>;
    } & RemoteOptionLoading)
  | ({
      readonly kind: "operation";
      readonly operationId: string;
      readonly path?: string;
      readonly valueField?: string;
      readonly labelField: string;
      readonly dependsOn?: OneOrMore<{
        readonly field: string;
        readonly param: string;
        readonly optional?: boolean;
      }>;
      readonly query?: Readonly<Record<string, string | number | boolean>>;
      readonly paged?: OptionPaging;
      readonly searchParam?: string;
    } & RemoteOptionLoading)
  | {
      readonly kind: "meta";
      readonly path: string;
      readonly valueField?: string;
      readonly labelField: string;
      readonly disabledWhen?: Rule;
      readonly hiddenWhen?: Rule;
      readonly preselectWhen?: Rule;
      readonly preselect?: "first";
      readonly imageField?: string;
      readonly descriptionField?: string;
    }
  | {
      readonly kind: "record";
      readonly from?: string;
      readonly path: string;
      readonly valueField?: string;
      readonly labelField: string;
      readonly disabledWhen?: Rule;
      readonly hiddenWhen?: Rule;
      readonly preselectWhen?: Rule;
      readonly preselect?: "first";
      readonly imageField?: string;
      readonly descriptionField?: string;
    };

export interface PickSource {
  readonly label: string;
  readonly operationId: string;
  readonly from?: { readonly resource: string; readonly param: string };
  readonly search?: string;
  readonly path?: string;
  readonly valueField?: string;
  readonly labelField?: string;
  readonly descriptionField?: string;
  readonly imageField?: string;
  readonly preselectWhen?: Rule;
  readonly item?: { readonly field: string; readonly values?: Readonly<Record<string, unknown>> };
}
