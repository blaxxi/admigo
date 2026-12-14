import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { messagePlan, Thread } from "../../src";
import { createTestAdmin } from "../factories";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

function part(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const FIELDS: readonly FieldDef[] = [
  part("role", "enum", { enumValues: ["user", "assistant", "tool"] }),
  part("text", "string"),
  part("at", "datetime"),
  part("cost", "number"),
];

const ROWS = [
  { id: 1, role: "user", text: "Find a flight to Lisbon", at: "2026-11-01T10:00:00Z", cost: null },
  { id: 2, role: "tool", text: "search_flights()", at: "2026-11-01T10:00:01Z", cost: 0.002 },
  {
    id: 3,
    role: "assistant",
    text: "Here are three flights",
    at: "2026-11-01T10:00:02Z",
    cost: 0.004,
  },
];

function ChatPage(): ReactElement {
  return <Thread rows={ROWS} fields={FIELDS} meta={["cost"]} className="max-w-xl" />;
}

function entries(): readonly Element[] {
  return [...document.querySelectorAll('[data-slot="thread-entry"]')];
}

afterEach(() => cleanup());

describe("thread building block", () => {
  it("should_render_message_rows_as_a_conversation_on_a_user_page", async () => {
    const { screen } = await renderShell("/chat", {
      admin: createTestAdmin([]),
      pages: [{ path: "/chat", element: <ChatPage /> }],
    });

    await expect.element(screen.getByText("Here are three flights")).toBeVisible();
    expect(entries().map((entry) => entry.getAttribute("data-side"))).toEqual([
      "start",
      "end",
      "end",
    ]);
    expect(entries()[1]?.hasAttribute("data-quiet")).toBe(true);
    expect(document.querySelector('[data-slot="message-thread"]')?.classList).toContain("max-w-xl");
    expect(document.querySelectorAll('[data-slot="thread-meta"]')).toHaveLength(2);
  });

  it("should_find_the_message_parts_of_a_field_list", () => {
    const plan = messagePlan(FIELDS);

    expect(plan?.body.name).toBe("text");
    expect(plan?.speaker?.name).toBe("role");
  });
});
