import { expect, it } from "vitest";
import {
  describe as describeApp,
  describeMetadata,
  descriptionLines,
} from "../src/commands/describe.js";
import { loadApp } from "../src/config/load.js";
import { createApp, input } from "./helpers.js";

it("should_list_every_resource_briefly_when_no_resource_is_named", async () => {
  const { directory, generated } = await createApp({ source: "openapi", input });
  const result = await describeApp({ dir: directory }, { log: () => {} });
  expect(result.resources).toHaveLength(generated.resources.length);
  const first = result.resources[0]!;
  expect(first).toMatchObject({ name: generated.resources[0]!.name });
  expect(first.fields).toBeTypeOf("number");
});

it("should_show_fields_and_operation_params_when_a_resource_is_named", async () => {
  const { directory, generated } = await createApp({ source: "openapi", input });
  const name = generated.resources.find((resource) => resource.operations.list)!.name;
  const lines: string[] = [];
  const result = await describeApp(
    { dir: directory, resource: name },
    { log: (text) => lines.push(text) },
  );
  expect(result.resource?.name).toBe(name);
  expect(result.resource?.fields.length).toBeGreaterThan(0);
  expect(result.resource?.fields[0]).toHaveProperty("type");
  const list = result.resource?.operations.find((operation) => operation.crud === "list");
  expect(list?.params.some((param) => param.in === "query")).toBe(true);
  expect(lines.join("\n")).toContain(name);
});

it("should_suggest_close_names_when_the_resource_is_unknown", async () => {
  const { directory, generated } = await createApp({ source: "openapi", input });
  const name = generated.resources[0]!.name;
  await expect(
    describeApp({ dir: directory, resource: `${name}x` }, { log: () => {} }),
  ).rejects.toMatchObject({ code: "unknown_resource", safeMessage: expect.stringContaining(name) });
});

it("should_name_the_crud_operations_the_config_turned_off", async () => {
  const { directory } = await createApp({ source: "openapi", input });
  const { resolved } = await loadApp(directory);
  const target = resolved.resources.find((resource) => resource.operations.delete)!;
  const metadata = {
    ...resolved,
    resources: resolved.resources.map((resource) =>
      resource === target
        ? { ...resource, operations: { ...resource.operations, delete: false } }
        : resource,
    ),
  };
  const description = describeMetadata(metadata, target.name);
  expect(description.resource?.off).toEqual(["delete"]);
  expect(description.resources.find((resource) => resource.name === target.name)?.off).toEqual([
    "delete",
  ]);
  expect(descriptionLines(description)[0]).toMatch(/; turned off: delete$/);
});
