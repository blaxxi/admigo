import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const CHAT_ID = "c1";
const READS = 12;
const READ = { list: true, get: false, create: false, update: false, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const toChat = field("chatId", "relation", { relation: { resource: "chats", kind: "belongsTo" } });

const RESOURCES: readonly ResourceDef[] = [
  {
    name: "chats",
    label: "Chats",
    path: "/chats",
    idField: "id",
    titleField: "title",
    fields: [field("id", "string"), field("title", "string")],
    operations: { ...READ, get: true },
  },
  {
    name: "chat-readings",
    label: "Chat readings",
    path: "/chat-readings",
    idField: "id",
    fields: [
      field("id", "string"),
      toChat,
      field("adminEmail", "email", { label: "Admin" }),
      field("createdAt", "datetime", { label: "Created at" }),
    ],
    operations: READ,
  },
  {
    name: "chat-messages",
    label: "Messages",
    path: "/chat-messages",
    idField: "id",
    fields: [
      field("id", "string"),
      toChat,
      field("role", "enum", { enumValues: ["user", "assistant"] }),
      field("text", "text"),
      field("createdAt", "datetime"),
    ],
    operations: READ,
  },
];

const ROWS: Readonly<Record<string, readonly Row[]>> = {
  chats: [{ id: CHAT_ID, title: "Weekend in Amsterdam" }],
  "chat-readings": Array.from({ length: READS }, (_, index) => ({
    id: `r${String(index)}`,
    chatId: CHAT_ID,
    adminEmail: "admin@example.test",
    createdAt: `2026-12-0${String((index % 6) + 1)}T10:00:00Z`,
  })),
  "chat-messages": [
    {
      id: "m1",
      chatId: CHAT_ID,
      role: "user",
      text: "Amsterdam weekend",
      createdAt: "2026-12-06T19:09:00Z",
    },
    {
      id: "m2",
      chatId: CHAT_ID,
      role: "assistant",
      text: "Here is a plan",
      createdAt: "2026-12-06T19:10:00Z",
    },
  ],
};

function chatAdmin(): Admin {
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
    list: async (def) => {
      const rows = ROWS[def.name] ?? [];
      return { items: rows, total: rows.length };
    },
    get: async () => ROWS["chats"]?.[0] ?? {},
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: RESOURCES,
  });
  return createAdmin(config, { adapter });
}

function sectionOrder(): readonly string[] {
  return [
    ...document.querySelectorAll('[data-slot="related-thread"], [data-slot="related-list"]'),
  ].map((section) => section.querySelector("h2")?.textContent ?? "");
}

afterEach(() => cleanup());

describe("related sections by child shape", () => {
  it("should_show_the_conversation_above_a_folded_list_of_who_read_it", async () => {
    const { screen } = await renderShell(`/chats/${CHAT_ID}`, { admin: chatAdmin() });

    const readings = screen.getByRole("button", { name: "Chat readings" });
    await expect.element(readings).toHaveAttribute("aria-expanded", "false");
    await expect.poll(sectionOrder).toEqual(["Messages", "Chat readings"]);
    expect(document.querySelector('[data-relation] table [data-row-id^="r"]')).toBeNull();

    await userEvent.click(readings);

    await expect.element(readings).toHaveAttribute("aria-expanded", "true");
    await expect
      .poll(() => document.querySelectorAll('[data-slot="related-list"] tbody tr').length)
      .toBeGreaterThan(0);
  });
});
