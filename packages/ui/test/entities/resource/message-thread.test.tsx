import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { MessageThread } from "../../../src/entities/resource";
import type { ThreadSettings } from "../../../src/shared/config";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const LONG =
  "You may return any product within thirty days.\nReturns must include at least one order number, and the store never accepts a return after the season closes.";
const CARD_PADDING_PX = 12;
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function fieldOf(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

const MESSAGES = fieldOf("messages", "list", {
  label: "Messages",
  items: fieldOf("message", "object", {
    fields: [
      fieldOf("id", "string"),
      fieldOf("position", "integer"),
      fieldOf("role", "enum", { enumValues: ["user", "assistant"] }),
      fieldOf("content", "string"),
      fieldOf("photos", "list", {
        items: fieldOf("photo", "object", {
          fields: [fieldOf("id", "string"), fieldOf("url", "string"), fieldOf("width", "integer")],
        }),
      }),
      fieldOf("citations", "list", {
        items: fieldOf("citation", "object", {
          fields: [fieldOf("title", "string"), fieldOf("excerpt", "string")],
        }),
      }),
      fieldOf("photo_count", "integer", { label: "Photo count" }),
      fieldOf("general_knowledge", "boolean"),
      fieldOf("attempt", "object", {
        fields: [
          fieldOf("id", "string"),
          fieldOf("status", "enum", {
            enumValues: ["completed", "failed"],
            enumLabels: { completed: "Completed", failed: "Failed" },
          }),
          fieldOf("model", "string"),
          fieldOf("latency_ms", "integer", { format: "duration", unit: "ms" }),
          fieldOf("cost_usd", "money", {
            money: { scale: "decimal", currency: "USD", fractionDigits: 4 },
          }),
          fieldOf("input_tokens", "integer"),
          fieldOf("output_tokens", "integer"),
          fieldOf("timings_ms", "json", { unit: "ms" }),
        ],
      }),
      fieldOf("created_at", "datetime"),
    ],
  }),
});

const CHATS: ResourceDef = {
  name: "conversations",
  label: "Chats",
  path: "/conversations",
  idField: "id",
  fields: [fieldOf("id", "string"), MESSAGES],
  operations: { list: true, get: true, create: false, update: false, delete: false },
};

const VALUE = [
  {
    id: "m2",
    position: 2,
    role: "assistant",
    content: LONG,
    photos: [],
    photo_count: 0,
    general_knowledge: true,
    citations: [
      { title: "Returns", excerpt: "Return any product." },
      { title: "Setup", excerpt: "No trades during setup." },
    ],
    attempt: {
      id: "a7",
      status: "failed",
      model: "gpt-mini",
      latency_ms: 12000,
      cost_usd: 0.0123,
      input_tokens: 1200,
      output_tokens: 340,
      timings_ms: { retrieval: 120, model: 2400 },
    },
    created_at: "2026-11-03T10:01:00Z",
  },
  {
    id: "m1",
    position: 1,
    role: "user",
    content: "Can I trade on the first turn?",
    photos: [{ id: "p1", url: PIXEL, width: 1 }],
    photo_count: 1,
    general_knowledge: false,
    attempt: null,
    created_at: "2026-11-03T10:00:00Z",
  },
  {
    id: "m3",
    position: 3,
    role: "user",
    content: "Thanks!",
    photos: [],
    photo_count: 0,
    general_knowledge: false,
    attempt: null,
    created_at: "2026-11-05T08:00:00Z",
  },
];

const CUSTOM: ThreadSettings = {
  align: { by: "role", end: "user" },
  badges: [
    { when: { field: "general_knowledge", op: "eq", value: true }, label: "General knowledge" },
    { when: { field: "photo_count", op: "eq", value: 1 }, label: "{photo_count} photo" },
    { when: { field: "attempt.status", op: "neq", value: "completed" }, field: "attempt.status" },
  ],
  meta: ["attempt.model", "attempt.latency_ms"],
  link: {
    label: "Review attempt",
    to: { resource: "orders", id: "{attempt.id}" },
  },
};

describe("message thread", () => {
  it("should_show_every_message_in_full_with_its_speaker_in_order", async () => {
    const screen = await renderWithProviders(
      <MessageThread def={CHATS} field={MESSAGES} value={VALUE} />,
    );

    const entries = [...document.querySelectorAll('[data-slot="thread-entry"]')];
    await expect.element(screen.getByText("Thanks!")).toBeVisible();
    expect(
      entries.map((entry) => entry.querySelector('[data-slot="thread-speaker"]')?.textContent),
    ).toEqual(["User", "Assistant", "User"]);
    const body = entries[1]?.querySelector('[data-slot="thread-body"]');
    expect(body?.textContent).toBe(LONG);
    expect(body === null || body === undefined ? "" : getComputedStyle(body).whiteSpace).toBe(
      "pre-line",
    );
  });

  it("should_show_photos_only_when_a_message_has_them_and_never_a_zero_count", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />);

    const entries = [...document.querySelectorAll('[data-slot="thread-entry"]')];
    expect(entries[0]?.querySelectorAll("img").length).toBe(1);
    expect(entries[1]?.querySelectorAll("img").length).toBe(0);
    expect(document.body.textContent).not.toMatch(/Photo count|·\s*·/);
  });

  it("should_group_messages_by_day_when_the_thread_spans_days", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />);

    expect(document.querySelectorAll('[data-slot="thread-day"]').length).toBe(2);
  });

  it("should_set_questions_and_answers_apart_when_the_thread_aligns_by_role", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: { threads: { "conversations.messages": CUSTOM } },
    });

    const entries = [...document.querySelectorAll('[data-slot="thread-entry"]')];
    expect(entries.map((entry) => entry.getAttribute("data-side"))).toEqual([
      "end",
      "start",
      "end",
    ]);
    expect(entries[0]?.querySelector('[data-slot="thread-bubble"]')).not.toBeNull();
  });

  it("should_inset_bubble_text_by_the_card_padding_scale", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: { threads: { "conversations.messages": CUSTOM } },
    });
    const bubble = document.querySelector<HTMLElement>(
      '[data-side="start"] [data-slot="thread-bubble"]',
    );
    const first = document
      .createTreeWalker(bubble ?? document.body, NodeFilter.SHOW_TEXT)
      .nextNode();
    const text = document.createRange();
    text.selectNodeContents(first ?? document.body);
    const glyphs = text.getClientRects()[0];
    const line = Number.parseFloat(
      getComputedStyle(first?.parentElement ?? document.body).lineHeight,
    );
    const frame = bubble?.getBoundingClientRect();
    const border = Number.parseFloat(getComputedStyle(bubble ?? document.body).borderTopWidth);

    const top =
      (glyphs?.top ?? 0) - (line - (glyphs?.height ?? 0)) / 2 - (frame?.top ?? 0) - border;

    expect(top).toBeGreaterThanOrEqual(CARD_PADDING_PX);
  });

  it("should_badge_each_message_by_its_rules_and_show_its_status", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: { threads: { "conversations.messages": CUSTOM } },
    });

    const badges = [...document.querySelectorAll('[data-slot="thread-entry"]')].map((entry) =>
      [...entry.querySelectorAll('[data-slot="thread-badge"]')].map((badge) => badge.textContent),
    );
    expect(badges).toEqual([["1 photo"], ["General knowledge", "Failed"], []]);
  });

  it("should_show_an_enum_badge_as_its_own_tag_without_a_frame_around_it", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: { threads: { "conversations.messages": { badges: [{ field: "role" }] } } },
    });

    const badge = document.querySelector<HTMLElement>('[data-slot="thread-badge"]');
    const tag = badge?.querySelector<HTMLElement>('[data-slot="tag"]');
    expect(tag).not.toBeNull();
    expect(getComputedStyle(badge ?? document.body).borderTopWidth).toBe("0px");
    expect(badge?.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      tag?.getBoundingClientRect().height ?? Infinity,
    );
  });

  it("should_color_a_nested_status_badge_with_its_status_tone", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: {
        threads: { "conversations.messages": CUSTOM },
        statuses: {
          "conversations.messages.attempt.status": { failed: { glyph: "filled", hue: "red" } },
        },
      },
    });

    const badge = [...document.querySelectorAll('[data-slot="thread-badge"]')].find(
      (node) => node.textContent === "Failed",
    );
    expect(badge?.querySelector('[data-slot="status-tag"]')?.getAttribute("data-hue")).toBe("red");
  });

  it("should_format_meta_values_by_their_fields_and_fill_meta_templates", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: {
        threads: {
          "conversations.messages": {
            ...CUSTOM,
            meta: [
              "attempt.cost_usd",
              "{attempt.input_tokens} in / {attempt.output_tokens} out",
              "{attempt.latency_ms}",
            ],
          },
        },
      },
    });

    const meta = document.querySelectorAll('[data-slot="thread-meta"]')[0];
    expect(meta?.textContent).toContain("$0.0123");
    expect(meta?.textContent).toContain("1200 in / 340 out");
    expect(meta?.textContent).toContain("12s");
    expect(meta?.textContent).not.toContain("{");
    const money = [...(meta?.querySelectorAll("span") ?? [])].find(
      (node) => node.textContent === "$0.0123",
    );
    expect(getComputedStyle(money ?? document.body).color).toBe(
      getComputedStyle(meta ?? document.body).color,
    );
  });

  it("should_write_each_key_of_an_object_meta_value_with_its_unit", async () => {
    await renderWithProviders(<MessageThread def={CHATS} field={MESSAGES} value={VALUE} />, {
      settings: {
        threads: { "conversations.messages": { ...CUSTOM, meta: ["{attempt.timings_ms}"] } },
      },
    });

    const meta = document.querySelectorAll('[data-slot="thread-meta"]')[0];
    expect(meta?.textContent).toContain("retrieval 120 ms · model 2,400 ms");
  });

  it("should_show_the_metrics_line_and_a_link_only_on_messages_that_have_them", async () => {
    const screen = await renderWithProviders(
      <MessageThread def={CHATS} field={MESSAGES} value={VALUE} />,
      { settings: { threads: { "conversations.messages": CUSTOM } } },
    );

    const entries = [...document.querySelectorAll('[data-slot="thread-entry"]')];
    const meta = entries[1]?.querySelector('[data-slot="thread-meta"]');
    expect(meta?.textContent).toContain("gpt-mini");
    expect(meta?.textContent).toContain("12s");
    expect(entries[0]?.querySelector('[data-slot="thread-meta"]')).toBeNull();
    await expect
      .element(screen.getByRole("link", { name: "Review attempt" }))
      .toHaveAttribute("href", "/orders/a7");
    expect(document.querySelectorAll('[data-slot="thread-link"]').length).toBe(1);
  });

  it("should_leave_out_the_bubble_when_a_message_has_no_text_or_photos", async () => {
    const silent = {
      id: "m4",
      position: 4,
      role: "assistant",
      content: "",
      photos: [],
      photo_count: 0,
      general_knowledge: false,
      attempt: { id: "a8", status: "failed", model: "gpt-mini", latency_ms: 12000 },
      created_at: "2026-11-05T08:01:00Z",
    };
    await renderWithProviders(
      <MessageThread def={CHATS} field={MESSAGES} value={[...VALUE, silent]} />,
      { settings: { threads: { "conversations.messages": CUSTOM } } },
    );

    const last = [...document.querySelectorAll('[data-slot="thread-entry"]')].at(-1);
    expect(last?.querySelector('[data-slot="thread-bubble"]')).toBeNull();
    expect(last?.querySelector('[data-slot="thread-meta"]')?.textContent).toContain("gpt-mini");
  });

  it("should_render_a_markdown_body_with_its_citation_markers", async () => {
    const parts = MESSAGES.items?.fields ?? [];
    const rich: FieldDef = {
      ...MESSAGES,
      items: fieldOf("message", "object", {
        fields: parts.map((part) =>
          part.name === "content" ? { ...part, format: "markdown", markers: "citations" } : part,
        ),
      }),
    };
    const answer = { ...VALUE[0], content: "You **may** trade [1]." };
    await renderWithProviders(<MessageThread def={CHATS} field={rich} value={[answer]} />);

    const body = document.querySelector('[data-slot="thread-body"]');
    await expect.poll(() => body?.querySelector("strong")?.textContent).toBe("may");
    expect(body?.querySelector('[data-slot="citation-marker"]')?.textContent).toBe("1");
  });

  it("should_never_load_a_remote_image_from_a_message_body", async () => {
    const parts = MESSAGES.items?.fields ?? [];
    const rich: FieldDef = {
      ...MESSAGES,
      items: fieldOf("message", "object", {
        fields: parts.map((part) =>
          part.name === "content" ? { ...part, format: "markdown" } : part,
        ),
      }),
    };
    const answer = { ...VALUE[0], content: "See ![x](https://tracker.invalid/t.png?m=1)" };
    await renderWithProviders(<MessageThread def={CHATS} field={rich} value={[answer]} />);

    await expect
      .poll(() => document.querySelector('[data-slot="thread-body"]')?.textContent)
      .toContain("tracker.invalid");
    expect(document.querySelector('[data-slot="thread-body"] img')).toBeNull();
  });
});

describe("message items", () => {
  it("should_list_a_message_s_own_items_under_its_body", async () => {
    const screen = await renderWithProviders(
      <MessageThread def={CHATS} field={MESSAGES} value={VALUE} />,
      {
        settings: {
          threads: { "conversations.messages": { ...CUSTOM, items: "citations" } },
          fields: {
            conversations: {
              "messages.citations": {
                as: "numbered",
                item: { title: "{title}", quote: "{excerpt}" },
              },
            },
          },
        },
      },
    );

    await expect.element(screen.getByText("Return any product.")).toBeVisible();
    const entries = [...document.querySelectorAll('[data-slot="thread-entry"]')];
    const items = entries[1]?.querySelector("ol");
    expect(items?.textContent).toContain("Setup");
    expect(entries[0]?.querySelector("ol")).toBeNull();
  });
});
