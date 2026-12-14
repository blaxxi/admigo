import type { ConfigOverrides, DataSourceOverride } from "./types.js";

type NoExtraKeys<T, Shape> = T & Record<Exclude<keyof T, keyof Shape>, never>;

type ExactOverrides<O> = O &
  ConfigOverrides &
  NoExtraKeys<O, ConfigOverrides> & {
    readonly dataSource?: NoExtraKeys<NonNullable<O[keyof O & "dataSource"]>, DataSourceOverride>;
  };

export function defineConfig<const O extends ConfigOverrides>(overrides: ExactOverrides<O>): O {
  return overrides;
}
