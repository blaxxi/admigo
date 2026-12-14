import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

const chats: ResourceDef = {
  name: "chats",
  label: "Chats",
  path: "chats",
  idField: "id",
  titleField: "topic",
  fields: [
    field("id", "integer"),
    field("topic", "string"),
    field("messages", "list", {
      items: field("message", "object", {
        fields: [
          field("id", "string"),
          field("position", "integer"),
          field("role", "enum", { enumValues: ["user", "assistant"] }),
          field("content", "text"),
          field("photo_count", "integer"),
          field("created_at", "datetime"),
        ],
      }),
    }),
  ],
  operations: OPERATIONS,
};

const CHAT = {
  id: 1,
  topic: "Returns",
  messages: [
    {
      id: "m1",
      position: 1,
      photo_count: 0,
      role: "user",
      content: "Can I return it?",
      created_at: "2026-11-03T10:00:00Z",
    },
    {
      id: "m2",
      position: 2,
      photo_count: 0,
      role: "assistant",
      content: "Yes.",
      created_at: "2026-11-03T10:00:05Z",
    },
    {
      id: "m3",
      position: 3,
      photo_count: 0,
      role: "user",
      content: "Thanks",
      created_at: "2026-11-03T10:01:00Z",
    },
  ],
};

function catalog(): Admin {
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
    list: async () => ({ items: [CHAT], total: 1 }),
    get: async () => CHAT,
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [chats],
  });
  return createAdmin(config, { adapter });
}

describe("record thread", () => {
  it("should_set_citation_markers_apart_in_a_record_text_section", async () => {
    const answers: ResourceDef = {
      ...chats,
      name: "answers",
      label: "Answers",
      path: "answers",
      fields: [
        field("id", "integer"),
        field("topic", "string"),
        field("output", "text", { format: "markdown", markers: "citations" }),
      ],
    };
    const answer = { id: 1, topic: "Returns", output: "You **may** return it [1]." };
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
      list: async () => ({ items: [answer], total: 1 }),
      get: async () => answer,
    };
    const config = resolveConfig({
      version: 1,
      dataSource: { kind: "memory", baseUrl: "memory:" },
      resources: [answers],
    });
    await renderShell("/answers/1", { admin: createAdmin(config, { adapter }) });

    await expect
      .poll(() => document.querySelector('[data-slot="citation-marker"]')?.textContent)
      .toBe("1");
  });

  it("should_not_repeat_thread_messages_in_the_record_timeline", async () => {
    await renderShell("/chats/1", { admin: catalog() });

    await expect
      .poll(() => document.querySelectorAll('[data-slot="thread-entry"]').length)
      .toBe(CHAT.messages.length);
    expect(document.querySelector('[data-slot="timeline"]')).toBeNull();
  });
});
