import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { threadPlan } from "../../../src/entities/resource/model/thread";

function fieldOf(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

function listOf(name: string, fields: readonly FieldDef[]): FieldDef {
  return fieldOf(name, "list", { items: fieldOf(name, "object", { fields }) });
}

const PHOTOS = fieldOf("photos", "list", {
  items: fieldOf("photo", "object", {
    fields: [fieldOf("id", "string"), fieldOf("url", "string"), fieldOf("width", "integer")],
  }),
});

describe("threadPlan", () => {
  it("should_read_a_list_of_role_content_and_time_items_as_a_conversation", () => {
    const messages = listOf("messages", [
      fieldOf("id", "string"),
      fieldOf("position", "integer"),
      fieldOf("role", "enum", { enumValues: ["user", "assistant"] }),
      fieldOf("content", "string"),
      PHOTOS,
      fieldOf("photo_count", "integer"),
      fieldOf("created_at", "datetime"),
    ]);

    const plan = threadPlan(messages);

    expect(plan?.speaker?.name).toBe("role");
    expect(plan?.body.name).toBe("content");
    expect(plan?.time?.name).toBe("created_at");
    expect(plan?.attachments?.name).toBe("photos");
    expect(plan?.order?.name).toBe("position");
  });

  it("should_not_read_line_items_or_addresses_as_a_conversation", () => {
    const lines = listOf("lines", [
      fieldOf("product", "string"),
      fieldOf("quantity", "integer"),
      fieldOf("price", "money"),
    ]);
    const notes = listOf("notes", [fieldOf("text", "string")]);

    expect(threadPlan(lines)).toBeUndefined();
    expect(threadPlan(notes)).toBeUndefined();
  });
});
