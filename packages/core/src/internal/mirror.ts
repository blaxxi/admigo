import { z } from "zod";

type Missing<A, B> = Exclude<A, B> | Exclude<B, A>;

type Exactly<T, L extends readonly unknown[]> = [Missing<T, L[number]>] extends [never]
  ? unknown
  : { readonly missing: Missing<T, L[number]> };

export type ShapeOf<T> = { readonly [K in keyof T]-?: z.core.$ZodType<T[K]> };

export function oneOf<T extends string>() {
  return <const L extends readonly [T, ...T[]]>(...values: L & Exactly<T, L>) => z.enum(values);
}
