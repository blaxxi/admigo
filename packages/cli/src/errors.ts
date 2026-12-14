export class InstallerError extends Error {
  readonly diagnostics?: string[];

  constructor(
    public readonly code: string,
    public readonly safeMessage: string,
    details: { diagnostics?: string[]; message?: string } = {},
  ) {
    super(details.message ?? safeMessage);
    this.name = "InstallerError";
    if (details.diagnostics) this.diagnostics = details.diagnostics;
  }
}
