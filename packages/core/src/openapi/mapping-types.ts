import type { AdminErrorKind } from "../errors.js";
import type { FilterOp } from "../model/index.js";

type FilterMapping = {
  readonly param: string;
  readonly ops: { readonly [Op in FilterOp]?: string };
  readonly opStyle: "suffix" | "value-prefix" | "param-template";
  readonly arraySeparator: string;
  readonly booleans?: { readonly true: string; readonly false: string };
  readonly arrayParams?: "join" | "repeat" | "brackets";
};

type SortMapping = {
  readonly param: string;
  readonly descPrefix: string;
  readonly separator: string;
  readonly directionParam?: string;
};

type PageMapping =
  | { readonly kind: "offset"; readonly pageParam: string; readonly perPageParam: string }
  | { readonly kind: "cursor"; readonly afterParam: string; readonly firstParam: string };

export type ItemEnvelope = {
  readonly key: string;
  readonly siblings: readonly string[];
};

type ResponseMapping = {
  readonly itemsPath: string;
  readonly totalPath?: string;
  readonly totalHeader?: "X-Total-Count";
  readonly linksHeader?: "Link";
  readonly nextCursorPath?: string;
  readonly itemEnvelope?: ItemEnvelope;
};

export type FormEncoding = {
  readonly trueValue: string;
  readonly falseValue: string;
  readonly nullValue: string;
  readonly nestedKey: string;
};

export type MethodOverride = {
  readonly field?: string;
  readonly header?: string;
};

type WritesMapping =
  | { readonly multipartUpdate?: "put"; readonly form?: FormEncoding }
  | {
      readonly multipartUpdate: "methodOverride";
      readonly methodOverride: MethodOverride;
      readonly form?: FormEncoding;
    };

type KeyPath = readonly string[];

export type ErrorFormat = {
  readonly errorsKey: string;
  readonly messageKeys: readonly string[];
  readonly codePaths: readonly KeyPath[];
  readonly validationMessageKeys: readonly string[];
  readonly formMessageKeys: readonly string[];
  readonly formErrorKeys: readonly string[];
  readonly entryFieldKeys: readonly string[];
  readonly entryPointerPaths: readonly KeyPath[];
  readonly entryMessageKeys: readonly string[];
  readonly entryFormMessageKeys: readonly string[];
  readonly pointerPrefixes: readonly KeyPath[];
  readonly statusKinds: Readonly<Record<string, AdminErrorKind>>;
};

export type ErrorFormatOverrides = Partial<ErrorFormat>;

export type FilterListMapping = {
  readonly param: string;
  readonly field: string;
  readonly values: string;
  readonly exclude?: string;
  readonly fields?: readonly string[];
};

export type RestQueryMapping = {
  readonly filter: FilterMapping;
  readonly filterList?: FilterListMapping;
  readonly search?: { readonly param: string };
  readonly sort: SortMapping;
  readonly page: PageMapping;
  readonly response: ResponseMapping;
  readonly writes?: WritesMapping;
  readonly errors?: ErrorFormatOverrides;
};

export type RestValidateOnly = {
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly fields?: { readonly header: string } | { readonly param: string };
  readonly fieldSeparator?: string;
  readonly confirm: { readonly header: string; readonly value?: string };
};
