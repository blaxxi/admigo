import type { DataAdapter } from "../../adapter/types.js";
import { titleFilterOp } from "../../internal/title-filter.js";
import type { ResourceDef } from "../../model/index.js";
import type { ConfigIssue, ConfigIssueCode } from "../types.js";

export function globalSearchIssues(
  resource: ResourceDef,
  adapter: Pick<DataAdapter, "capabilities"> | undefined,
): ConfigIssue[] {
  const settings = resource.globalSearch;
  if (settings === undefined) return [];
  const base = `resources.${resource.name}.globalSearch`;
  const fieldNames = new Set(resource.fields.map((f) => f.name));
  const issue = (code: ConfigIssueCode, path: string, message: string): ConfigIssue => ({
    code,
    resource: resource.name,
    field: "",
    path,
    message,
  });
  const issues: ConfigIssue[] = [];
  const named = [
    ["title", settings.title],
    ["subtitle", settings.subtitle],
  ] as const;
  for (const [key, name] of named) {
    if (name === undefined || fieldNames.has(name)) continue;
    const message = `Global search ${key} references unknown field "${name}"`;
    issues.push(issue("globalSearch.unknownField", `${base}.${key}`, message));
  }
  const searchable =
    resource.search !== false && (adapter === undefined || adapter.capabilities(resource).search);
  if (!searchable && titleFilterOp(resource, settings.title) === undefined) {
    issues.push(
      issue(
        "globalSearch.unsupported",
        base,
        `Global search needs a search-capable adapter for "${resource.name}"`,
      ),
    );
  }
  return issues;
}
