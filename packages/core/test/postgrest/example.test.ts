import { expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { teamflowPostgrestResources } from "./example-resources.js";

const baseUrl = "https://teamflow.test";

it("should_infer_tenant_relations_when_composite_constraints_cover_a_simple_primary_key", () => {
  const result = introspectPostgrest(spec, { baseUrl, resources: teamflowPostgrestResources });
  const tasks = result.config.resources.find((r) => r.name === "tasks")!;
  expect(tasks.fields.find((f) => f.name === "project_id")?.relation).toMatchObject({
    resource: "projects",
    kind: "belongsTo",
  });
  expect(tasks.fields.find((f) => f.name === "organization_id")?.relation).toBeUndefined();
  expect(result.config.resources.find((r) => r.name === "projects")?.relations).toContainEqual(
    expect.objectContaining({ resource: "tasks", foreignKey: "project_id", kind: "hasMany" }),
  );
  expect(tasks.relations).toContainEqual(
    expect.objectContaining({ resource: "comments", foreignKey: "task_id", kind: "hasMany" }),
  );
  expect(tasks.relations).toContainEqual(
    expect.objectContaining({ resource: "labels", through: "task_labels", kind: "manyToMany" }),
  );
});
