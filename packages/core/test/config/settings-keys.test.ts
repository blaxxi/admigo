import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate/index.js";
import { makeCatalog, makeField, makeResource } from "../factories.js";

const ACCOUNTS = makeResource({
  name: "accounts",
  fields: [makeField({ name: "id", type: "integer" }), makeField({ name: "email" })],
  relations: [
    {
      name: "tokens",
      label: "Tokens",
      resource: "accounts-tokens",
      foreignKey: "account_id",
      kind: "hasMany",
    },
  ],
});
const TOKENS = makeResource({
  name: "accounts-tokens",
  fields: [makeField({ name: "id", type: "integer" }), makeField({ name: "label" })],
});

function issuesFor(settings: Readonly<Record<string, Readonly<Record<string, unknown>>>>) {
  return validateConfig(makeCatalog([ACCOUNTS, TOKENS]), { settings });
}

describe("resource-keyed settings", () => {
  it("should_warn_when_a_settings_key_names_a_relation_and_point_at_its_resource", () => {
    expect(issuesFor({ "display.lists": { tokens: { rowTones: [] } } })).toEqual([
      {
        code: "settings.unknownResource",
        resource: "tokens",
        field: "",
        path: "display.lists.tokens",
        message:
          "display.lists.tokens: no resource 'tokens'; the relation accounts.tokens lists 'accounts-tokens'",
        severity: "warning",
      },
    ]);
  });

  it("should_warn_when_a_settings_key_names_nothing_known", () => {
    expect(issuesFor({ "display.forms": { ghosts: {} } })).toEqual([
      expect.objectContaining({
        code: "settings.unknownResource",
        path: "display.forms.ghosts",
        message: "display.forms.ghosts: no resource 'ghosts'",
        severity: "warning",
      }),
    ]);
  });

  it("should_accept_keys_that_name_resources_in_every_map", () => {
    expect(
      issuesFor({
        "display.lists": { "accounts-tokens": {} },
        "display.records": { accounts: "tabs" },
        "display.sections": { accounts: {} },
        "display.fields": { "accounts-tokens": {} },
      }),
    ).toEqual([]);
  });
});
