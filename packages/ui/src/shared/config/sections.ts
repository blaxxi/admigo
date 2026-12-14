export type SectionRender = "facts" | "table" | "list";

export interface OperationSectionSource {
  readonly operation: string;
  readonly render?: SectionRender;
  readonly path?: string;
  readonly label?: string;
  readonly columns?: readonly string[];
  readonly showEmpty?: boolean;
  readonly empty?: { readonly title?: string; readonly description?: string };
}
