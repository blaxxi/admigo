export interface EmptyText {
  readonly title?: string;
  readonly description?: string;
}

export interface EmptyCopy extends EmptyText {
  readonly text?: string;
  readonly filtered?: string | EmptyText;
}
