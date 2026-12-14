export interface Translation {
  readonly key: string;
  readonly params: Readonly<Record<string, string>>;
}
