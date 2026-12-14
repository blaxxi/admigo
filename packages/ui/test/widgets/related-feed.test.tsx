import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { teamflowAdmin } from "../msw/teamflow";
import type { Sent } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { clearToasts } from "../toast";

const TASK_ID = "40000000-0000-4000-8000-000000000001";
const ORG = "10000000-0000-4000-8000-000000000001";
const MAYA = "20000000-0000-4000-8000-000000000001";
const LEO = "20000000-0000-4000-8000-000000000002";
const FIRST = "Picked this up. I will share a draft tomorrow.";
const SECOND = "Looks good on staging.";
const REPLY = "Shipped behind a flag.";

function tables() {
  return {
    tasks: [
      {
        id: TASK_ID,
        organization_id: ORG,
        project_id: "30000000-0000-4000-8000-000000000001",
        title: "Fix contest builder",
        description: "",
        status: "todo",
        priority: "high",
        assignee_id: LEO,
        due_on: null,
        estimate: 3,
        created_by: MAYA,
        created_at: "2026-11-02T09:00:00Z",
        updated_at: "2026-11-02T09:00:00Z",
      },
    ],
    profiles: [
      { id: MAYA, name: "Maya Chen", avatar_url: null },
      { id: LEO, name: "Leo Martins", avatar_url: null },
    ],
    comments: [
      {
        id: "c2",
        organization_id: ORG,
        task_id: TASK_ID,
        author_id: LEO,
        body: SECOND,
        created_at: "2026-11-03T10:00:00Z",
        updated_at: "2026-11-03T10:00:00Z",
      },
      {
        id: "c1",
        organization_id: ORG,
        task_id: TASK_ID,
        author_id: MAYA,
        body: FIRST,
        created_at: "2026-11-02T10:00:00Z",
        updated_at: "2026-11-02T10:00:00Z",
      },
    ],
  };
}

describe("related feed", () => {
  it("should_show_comments_as_a_conversation_in_posting_order", async () => {
    await renderShell(`/tasks/${TASK_ID}`, { admin: teamflowAdmin(tables()) });

    const feed = () => document.querySelector('[data-slot="related-feed"]');
    await expect.poll(() => feed()?.querySelectorAll('[data-slot="thread-entry"]').length).toBe(2);
    const entries = [...(feed()?.querySelectorAll('[data-slot="thread-entry"]') ?? [])];
    expect(entries.map((entry) => entry.querySelector("p")?.textContent)).toEqual([FIRST, SECOND]);
    await expect.poll(() => entries[0]?.textContent).toContain("Maya Chen");
  });

  it("should_post_a_comment_for_the_record_from_the_composer", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/tasks/${TASK_ID}`, {
      admin: teamflowAdmin(tables(), sent),
    });

    await userEvent.fill(screen.getByRole("textbox", { name: "Body" }), REPLY);
    await userEvent.click(screen.getByRole("button", { name: "Post" }));

    await expect
      .poll(() => sent.find((item) => item.table === "comments")?.body)
      .toEqual({
        task_id: TASK_ID,
        body: REPLY,
      });
  });

  it("should_explain_a_refused_comment_with_the_create_operation_copy", async () => {
    const admin = teamflowAdmin(tables(), [], {}, {}, {}, async () => undefined, {
      createOperations: ["comments"],
      operations: {
        "comments.create": {
          errors: { "409": { message: "This comment was already posted", field: "body" } },
        },
      },
      refuse: { comments: { status: 409, body: { message: "duplicate key value" } } },
    });
    const { screen } = await renderShell(`/tasks/${TASK_ID}`, { admin });

    await userEvent.fill(screen.getByRole("textbox", { name: "Body" }), REPLY);
    await userEvent.click(screen.getByRole("button", { name: "Post" }));

    const composer = screen.getByRole("textbox", { name: "Body" });
    await expect.element(screen.getByText("This comment was already posted")).toBeVisible();
    await expect.element(composer).toHaveAttribute("aria-invalid", "true");
    await expect.element(composer).toHaveValue(REPLY);
    await clearToasts();
  });
});
