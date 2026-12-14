import { applyEdits, modify, parse } from "jsonc-parser";
import type { ParseError } from "jsonc-parser";
import { parse as parseToml, patch as patchToml } from "@decimalturn/toml-patch";
import { z } from "zod";

const object = z.record(z.string(), z.unknown());

export function updateConfig(
  before: string,
  key: string,
  server: Record<string, unknown>,
  extension: string,
  name = "admigo",
): string {
  if (![".json", ".jsonc", ".toml"].includes(extension))
    throw new Error("Unsupported config extension. Use .json, .jsonc or .toml.");
  const errors: ParseError[] = [];
  const config = object.parse(
    extension === ".toml"
      ? parseToml(before || "")
      : parse(before || "{}", errors, { allowTrailingComma: true }),
  );
  if (errors.length) throw new Error("Invalid JSON config; file unchanged");
  const servers = object.parse(config[key] ?? {});
  const previous = object.parse(servers[name] ?? {});
  const entry = {
    ...previous,
    ...server,
    env: { ...object.parse(previous.env ?? {}), ...object.parse(server.env) },
  };
  if (previous.url || previous.serverUrl)
    throw new Error(
      "Admigo already has a remote server configuration; review it before replacing it",
    );
  if (extension === ".toml") {
    return patchToml(before, { ...config, [key]: { ...servers, [name]: entry } });
  }
  const indent = before.match(/\n([\t ]+)\S/)?.[1] ?? "  ";
  return applyEdits(
    before || "{}\n",
    modify(before || "{}\n", [key, name], entry, {
      formattingOptions: {
        insertSpaces: indent[0] !== "\t",
        tabSize: indent.length,
        eol: before.includes("\r\n") ? "\r\n" : "\n",
      },
    }),
  );
}
