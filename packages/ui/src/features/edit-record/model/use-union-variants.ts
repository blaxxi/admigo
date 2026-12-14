import type { FieldDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useAdmin } from "@/shared/api";
import { loadedVariants } from "./union-variants";

type Variant = NonNullable<FieldDef["union"]>["variants"][number];

const NONE: readonly Variant[] = [];

export function useUnionVariants(field: FieldDef): readonly Variant[] {
  const admin = useAdmin();
  const union = field.union;
  const from = union?.variantsFrom;
  const remote = useQuery({
    queryKey: ["admigo", "variants", from?.operationId, from?.path],
    enabled: from !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }) =>
      union === undefined || from === undefined
        ? NONE
        : loadedVariants(union, await admin.invoke(from.operationId, {}, { signal })),
  });
  if (union === undefined) return NONE;
  return from === undefined ? union.variants : (remote.data ?? NONE);
}
