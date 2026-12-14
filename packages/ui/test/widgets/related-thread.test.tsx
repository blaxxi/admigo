import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const PAGE_SIZE = 2;
const MESSAGES = 5;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const attempts: ResourceDef = {
  name: "attempts",
  label: "Attempts",
  path: "attempts",
  idField: "id",
  titleField: "question",
  fields: [field("id", "integer"), field("question", "string")],
  relations: [
    {
      name: "history",
      label: "Conversation",
      resource: "history",
      foreignKey: "attempt_id",
      kind: "hasMany",
    },
  ],
  operations: OPERATIONS,
};

const history: ResourceDef = {
  name: "history",
  label: "History",
  path: "history",
  idField: "id",
  fields: [
    field("id", "integer"),
    field("attempt_id", "integer", {
      filterOps: ["eq"],
      relation: { resource: "attempts", kind: "belongsTo", embedding: "id" },
    }),
    field("position", "integer"),
    field("role", "enum", { enumValues: ["user", "assistant"] }),
    field("content", "text"),
  ],
  operations: { ...OPERATIONS, get: false },
};

const ROWS: readonly Row[] = Array.from({ length: MESSAGES }, (_, index) => ({
  id: index + 1,
  attempt_id: 1,
  position: index + 1,
  role: index % 2 === 0 ? "user" : "assistant",
  content: `Message ${index + 1}`,
}));

function catalog(messages: readonly Row[]): Admin {
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["eq"],
    }),
    list: async (def, query: Query) => {
      const rows =
        def.name === "history"
          ? messages
          : def.name === "attempts"
            ? [{ id: 1, question: "Can I trade?" }]
            : [];
      const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: rows.length };
      const start = (page.page - 1) * page.perPage;
      return { items: rows.slice(start, start + page.perPage), total: rows.length };
    },
    get: async () => ({ id: 1, question: "Can I trade?" }),
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [attempts, history],
  });
  return createAdmin(config, { adapter });
}

const THREADS = { "attempts.history": { align: { by: "role", end: "user" } } } as const;

function bodies(): readonly (string | null | undefined)[] {
  return [
    ...document.querySelectorAll('[data-slot="related-thread"] [data-slot="thread-body"]'),
  ].map((body) => body.textContent);
}

function sides(): readonly (string | null)[] {
  return [
    ...document.querySelectorAll('[data-slot="related-thread"] [data-slot="thread-entry"]'),
  ].map((entry) => entry.getAttribute("data-side"));
}

function admin(rows: readonly Row[] = ROWS): Admin {
  return catalog(rows);
}

describe("related list as a thread", () => {
  it("should_show_message_children_as_a_thread_by_default_with_the_latest_messages", async () => {
    const { screen } = await renderShell("/attempts/1", {
      admin: admin(),
      threads: { "attempts.history": { pageSize: PAGE_SIZE } },
    });

    await expect.poll(bodies).toEqual(["Message 3", "Message 4", "Message 5"]);
    expect(document.querySelector('[data-slot="related-thread"] h2')?.textContent).toBe(
      "Conversation",
    );

    await userEvent.click(screen.getByRole("button", { name: "Load earlier messages" }));

    await expect
      .poll(bodies)
      .toEqual(["Message 1", "Message 2", "Message 3", "Message 4", "Message 5"]);
    expect(screen.getByRole("button", { name: "Load earlier messages" }).query()).toBeNull();
  });

  it("should_load_earlier_pages_when_the_list_answers_newest_first", async () => {
    const { screen } = await renderShell("/attempts/1", {
      admin: admin([...ROWS].reverse()),
      threads: { "attempts.history": { pageSize: PAGE_SIZE } },
    });

    await expect.poll(bodies).toEqual(["Message 4", "Message 5"]);

    await userEvent.click(screen.getByRole("button", { name: "Load earlier messages" }));

    await expect.poll(bodies).toEqual(["Message 2", "Message 3", "Message 4", "Message 5"]);
  });

  it("should_set_our_side_apart_from_the_people_we_answer_without_settings", async () => {
    await renderShell("/attempts/1", { admin: admin() });

    await expect.poll(bodies).toHaveLength(MESSAGES);
    expect(sides()).toEqual(["start", "end", "start", "end", "start"]);
  });

  it("should_follow_a_configured_alignment", async () => {
    await renderShell("/attempts/1", { admin: admin(), threads: THREADS });

    await expect.poll(bodies).toHaveLength(MESSAGES);
    expect(sides()).toEqual(["end", "start", "end", "start", "end"]);
  });

  it("should_describe_a_related_thread_under_its_title", async () => {
    const { screen } = await renderShell("/attempts/1", {
      admin: admin(),
      threads: {
        "attempts.history": { ...THREADS["attempts.history"], description: "Earlier messages" },
      },
    });

    await expect.poll(bodies).toHaveLength(MESSAGES);
    const region = screen.getByRole("region", { name: "Conversation" });
    await expect.element(region).toHaveAccessibleDescription("Earlier messages");
  });

  it("should_keep_the_table_when_the_thread_is_turned_off", async () => {
    await renderShell("/attempts/1", { admin: admin(), threads: { "attempts.history": false } });

    await expect.poll(() => document.querySelector("table")).not.toBeNull();
    expect(document.querySelector('[data-slot="related-thread"]')).toBeNull();
  });
});
