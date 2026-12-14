import { InstallerError } from "../errors.js";
import { appDirectory, savedReadPermission } from "../config/load.js";
import { writeFile } from "node:fs/promises";
import { prompts } from "../interview/run.js";
import type { Prompter } from "../interview/run.js";
import { checkedUrl, getText } from "../sources/network.js";
import type { Metadata, ReadPermission } from "../sources/load.js";
import { field, resource } from "../sources/recipes/types.js";

export async function probe(
  input: string,
  options: ReadPermission & { cwd?: string; yes?: boolean; output?: string },
  io: { log?: (message: string) => void; prompt?: Prompter } = {},
): Promise<Metadata> {
  const url = checkedUrl(input);
  let permission: ReadPermission = { ...options };
  try {
    permission = await savedReadPermission(
      await appDirectory(options.cwd ?? process.cwd()),
      permission,
    );
  } catch (error) {
    if (!(error instanceof InstallerError) || error.code !== "config_not_found") throw error;
  }
  if (!permission.allowRead && !options.yes && (io.prompt || process.stdin.isTTY)) {
    const explicit = await (io.prompt ?? prompts).confirm(
      `Send one read-only GET to ${url.origin}${url.pathname}? This may be a production API.`,
    );
    if (explicit) {
      permission.allowRead = true;
      permission.allowProduction = true;
    }
  }
  const { text } = await getText(url.href, permission);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new InstallerError(
      "invalid_response",
      "Probe response must be valid JSON containing records.",
    );
  }
  const rows: unknown = Array.isArray(value)
    ? value
    : value && typeof value === "object" && "data" in value
      ? value.data
      : value;
  const sample: unknown = Array.isArray(rows) ? rows[0] : rows;
  if (!sample || typeof sample !== "object" || Array.isArray(sample))
    throw new InstallerError(
      "invalid_response",
      "Probe response has no record object to infer; no metadata written",
    );
  const name = url.pathname.split("/").filter(Boolean).at(-1) ?? "records";
  const fields = Object.entries(sample).map(([name, value]) => ({
    ...field(
      name,
      typeof value === "number"
        ? Number.isInteger(value)
          ? "integer"
          : "number"
        : typeof value === "boolean"
          ? "boolean"
          : value && typeof value === "object"
            ? "json"
            : "string",
    ),
    nullable: value === null,
    readOnly: true,
  }));
  const inferred = resource(name, url.pathname, fields);
  const generated: Metadata = {
    version: 1,
    dataSource: { kind: "rest", baseUrl: url.origin },
    resources: [
      {
        ...inferred,
        origin: "probe",
        source: "probe",
        operations: {
          list: Array.isArray(rows),
          get: false,
          create: false,
          update: false,
          delete: false,
        },
      },
    ],
    operations: [],
  };
  const output = `${JSON.stringify({ generated, collection: Array.isArray(value) ? "array" : "data" }, null, 2)}\n`;
  if (options.output) await writeFile(options.output, output, { flag: "wx" });
  else (io.log ?? console.log)(output);
  return generated;
}
