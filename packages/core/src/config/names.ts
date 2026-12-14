type ManualShape = { readonly path: string } | { readonly fields: readonly unknown[] };

type Entries<O, K extends string> = O extends { readonly [P in K]?: infer V }
  ? NonNullable<V>
  : never;

type KeysWhere<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T] & string;

type ExcludedName<O> = O extends { readonly exclude?: readonly (infer E)[] }
  ? string extends E
    ? never
    : E
  : never;

type GeneratedResourceName<G> = G extends { readonly resources: readonly (infer R)[] }
  ? R extends { readonly name: infer N extends string }
    ? N
    : never
  : string;

type KeptOperationId<Op, Excluded> = Op extends { readonly id: infer I extends string }
  ? Op extends { readonly resource: Excluded }
    ? never
    : I
  : never;

type GeneratedOperationId<G, Excluded> = G extends { readonly operations: readonly (infer Op)[] }
  ? KeptOperationId<Op, Excluded>
  : string;

export type ResolvedResourceName<G, O> =
  | Exclude<GeneratedResourceName<G>, ExcludedName<O>>
  | KeysWhere<Entries<O, "resources">, ManualShape>;

export type ResolvedOperationId<G, O> = Exclude<
  GeneratedOperationId<G, ExcludedName<O>>,
  KeysWhere<Entries<O, "operations">, { readonly hidden: true }>
>;
