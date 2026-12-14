export type AdminErrorKind =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "notFound"
  | "conflict"
  | "unsupported"
  | "server"
  | "network";

export type AdminErrorDelivery = "notSent" | "sent" | "answered";

type FieldErrors = Readonly<Record<string, readonly string[]>>;

interface AdminErrorOptions {
  readonly status?: number;
  readonly fieldErrors?: FieldErrors;
  readonly formError?: string;
  readonly code?: string;
  readonly cause?: unknown;
  readonly delivery?: AdminErrorDelivery;
}

export class AdminError extends Error {
  readonly kind: AdminErrorKind;
  declare readonly status?: number;
  declare readonly fieldErrors?: FieldErrors;
  declare readonly formError?: string;
  declare readonly code?: string;
  declare readonly delivery?: AdminErrorDelivery;

  constructor(kind: AdminErrorKind, message: string, opts: AdminErrorOptions = {}) {
    super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
    this.name = "AdminError";
    this.kind = kind;
    if (opts.status !== undefined) this.status = opts.status;
    if (opts.fieldErrors !== undefined) this.fieldErrors = opts.fieldErrors;
    if (opts.formError !== undefined) this.formError = opts.formError;
    if (opts.code !== undefined) this.code = opts.code;
    if (opts.delivery !== undefined) this.delivery = opts.delivery;
  }
}
