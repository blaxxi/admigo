export interface DocumentDef {
  readonly name: string;
  readonly label: string;
  readonly read: string;
  readonly write?: string;
  readonly actions: readonly string[];
  readonly itemPath?: string;
}
