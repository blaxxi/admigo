import type { FieldDef } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "00000000-0000-4000-8000-000000000001";
const LABEL = "00000000-0000-4000-8000-0000000000c1";
const DOCS = "00000000-0000-4000-8000-0000000000c2";
const TASKS = 30;
const LINKED = 3;
const labelsField: FieldDef = {
  name: "labels",
  type: "list",
  label: "Labels",
  nullable: false,
  readOnly: true,
  required: false,
  filterOps: ["hasAny", "hasAll", "hasNone"],
  items: {
    name: "label",
    type: "object",
    label: "Label",
    nullable: false,
    readOnly: true,
    required: false,
  },
};

function tasks() {
  return Array.from({ length: TASKS }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    organization_id: ORG,
    title: `Task ${index + 1}`,
    status: "todo",
  }));
}

function admin() {
  return teamflowAdmin({
    labels: [{ id: LABEL, organization_id: ORG, name: "Design", color: "#2563eb" }],
    tasks: tasks(),
    task_labels: [],
    profiles: [],
  });
}

function linkedAdmin() {
  const rows = tasks();
  return teamflowAdmin(
    {
      labels: [
        { id: LABEL, organization_id: ORG, name: "Design", color: "#2563eb" },
        { id: DOCS, organization_id: ORG, name: "Docs", color: "#16a34a" },
      ],
      tasks: rows,
      task_labels: rows
        .slice(0, LINKED)
        .map((task) => ({ organization_id: ORG, task_id: task.id, label_id: LABEL })),
      profiles: [],
    },
    [],
    {},
    { tasks: [labelsField] },
  );
}

afterEach(() => cleanup());

describe("relations through a join table", () => {
  it("should_not_link_to_a_list_filter_the_related_resource_cannot_apply", async () => {
    await renderShell(`/labels/${LABEL}`, { admin: admin(), views: {} });
    await expect
      .poll(() => document.querySelector('[data-slot="related-list"]')?.textContent ?? "")
      .toContain("Task 1");

    const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-slot="related-list"] a')];
    expect(links.map((link) => link.getAttribute("href") ?? "")).not.toContainEqual(
      expect.stringContaining("label_id"),
    );
  });

  it("should_link_view_all_to_the_tasks_that_have_this_label", async () => {
    const admin = linkedAdmin();
    await renderShell(`/labels/${LABEL}`, { admin, views: {} });
    await expect
      .poll(() => document.querySelector('[data-slot="related-list"]')?.textContent ?? "")
      .toContain("Task 1");

    const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-slot="related-list"] a')];
    expect(links.map((link) => decodeURIComponent(link.getAttribute("href") ?? ""))).toContainEqual(
      expect.stringContaining(`f.labels.hasAny=${LABEL}`),
    );
  });

  it("should_show_the_label_filter_as_a_chip_and_list_only_linked_tasks", async () => {
    const { screen } = await renderShell(`/tasks?f.labels.hasAny=${LABEL}`, {
      admin: linkedAdmin(),
      views: {},
    });

    await expect
      .poll(() => document.querySelector('[data-slot="filter-bar"]')?.textContent ?? "")
      .toMatch(/Labels.*has any of.*Design/);
    await expect
      .poll(() => document.querySelectorAll('main tr[data-slot="row"]').length)
      .toBe(LINKED);
    await expect
      .element(screen.getByRole("button", { name: "Design", exact: true }))
      .toBeInTheDocument();
  });

  it("should_say_so_when_a_link_carries_a_filter_the_list_cannot_apply", async () => {
    await renderShell(`/tasks?f.label_id.eq=${LABEL}`, {
      admin: admin(),
      views: {},
      boards: { tasks: "status" },
    });

    await expect
      .poll(() => document.body.textContent ?? "")
      .toContain("Some parts of this link were ignored");
  });
});
