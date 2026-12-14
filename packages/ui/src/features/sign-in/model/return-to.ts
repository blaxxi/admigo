const HOME = "/";

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return HOME;
  if (value.includes("\\")) return HOME;
  return value;
}

export function callbackUrl(basePath: string | undefined, path: string): string {
  const base = (basePath ?? "").replace(/\/+$/u, "");
  return `${window.location.origin}${base}${path}`;
}
