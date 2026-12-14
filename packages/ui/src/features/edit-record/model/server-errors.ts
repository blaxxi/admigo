import { AdminError } from "@admigo/core";

export interface ServerErrors {
  readonly fields: readonly { readonly name: string; readonly message: string }[];
  readonly form: string | undefined;
}

function rootOf(path: string): string {
  return path.split(".")[0] ?? path;
}

export function serverErrors(error: unknown, known: readonly string[]): ServerErrors | undefined {
  if (!(error instanceof AdminError) || error.kind !== "validation") return undefined;
  const entries = Object.entries(error.fieldErrors ?? {});
  const owned = ([name]: readonly [string, unknown]) => known.includes(rootOf(name));
  const fields = entries
    .filter(owned)
    .map(([name, messages]) => ({ name, message: messages.join(" ") }));
  const stray = entries.filter((entry) => !owned(entry)).flatMap(([, messages]) => messages);
  const form = [error.formError, ...stray].filter((text) => text !== undefined).join(" ");
  if (form === "" && entries.length === 0 && error.message !== "")
    return { fields, form: error.message };
  return { fields, form: form === "" ? undefined : form };
}
