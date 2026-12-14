import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { useState } from "react";
import {
  Button,
  Callout,
  ChangedNotice,
  ItemList,
  Preformatted,
  Stack,
  Status,
  Text,
  useChangedSince,
} from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import { lintRendered } from "../visual-lint";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

describe("Callout", () => {
  it("should_announce_a_toned_note_with_its_title_body_and_action", async () => {
    await renderWithProviders(
      <Callout tone="danger" title="Choose pages" action={<Button>Pick pages</Button>}>
        <ul>
          <li>Pages 3 to 5 have no text.</li>
        </ul>
      </Callout>,
    );

    const note = page.getByRole("alert").filter({ hasText: "Choose pages" });
    await expect.element(note).toBeVisible();
    expect(note.element().getAttribute("data-tone")).toBe("danger");
    await expect.element(page.getByText("Pages 3 to 5 have no text.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Pick pages" })).toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it.each([
    [1280, 800],
    [390, 800],
  ] as const)(
    "should_pass_the_padding_and_gap_checks_with_a_body_and_an_action_at_%ipx",
    async (width, height) => {
      await page.viewport(width, height);
      await renderWithProviders(
        <main className="p-6">
          <Callout
            tone="warning"
            title="Photos are missing on 36 parcels"
            action={<Button variant="secondary">Open parcels</Button>}
          >
            Canopy stopped sending photos for parcels listed after 9:00.
          </Callout>
        </main>,
      );
      await expect.element(page.getByRole("button", { name: "Open parcels" })).toBeVisible();

      const found = await lintRendered("other", ["scale.card-padding", "void.grid-gap"]);

      expect(found.map((violation) => `${violation.rule}: ${violation.message}`)).toEqual([]);
    },
  );

  it("should_read_a_calm_note_as_a_status", async () => {
    await renderWithProviders(<Callout title="Review required" />);

    const note = page.getByRole("status").filter({ hasText: "Review required" });
    await expect.element(note).toBeVisible();
    expect(note.element().getAttribute("data-tone")).toBe("info");
  });
});

describe("Status note", () => {
  it("should_write_a_whole_line_beside_a_toned_icon", async () => {
    const line = "Clear: no questions waiting for review, no failed imports and no stale rules.";
    await renderWithProviders(
      <div className="w-60">
        <Status variant="note" tone="positive" label={line} />
      </div>,
    );

    const note = page.getByText(line).element().closest<HTMLElement>("[data-slot=status-note]");
    expect(note?.getAttribute("data-hue")).toBe("green");
    expect(note?.getBoundingClientRect().height ?? 0).toBeGreaterThan(20);
    expect(note?.querySelector("svg")).not.toBeNull();
  });
});

const TRANSCRIPT = Array.from({ length: 40 }, (_, line) => `Line ${String(line + 1)}`).join("\n");

const NARROW_PX = 320;
const TOKEN = "x".repeat(64);

describe("Text and Stack", () => {
  it("should_lay_out_toned_clamped_text_in_a_row_that_wraps", async () => {
    await renderWithProviders(
      <Stack direction="row" gap="sm" wrap align="center">
        <Text tone="muted" size="xs" mono>
          rules.example.test
        </Text>
        <Text tone="danger">Link withheld</Text>
        <Text clamp={2} className="w-40">
          A long reason that keeps going for a while so it needs more than two lines in a narrow
          column and gets cut with an ellipsis.
        </Text>
      </Stack>,
    );

    const row = document.querySelector<HTMLElement>("[data-slot=stack]");
    expect(row && getComputedStyle(row).flexDirection).toBe("row");
    expect(row && getComputedStyle(row).flexWrap).toBe("wrap");
    const host = page.getByText("rules.example.test").element();
    expect(getComputedStyle(host).fontFamily).toMatch(/mono/iu);
    expect(page.getByText("Link withheld").element().getAttribute("data-tone")).toBe("danger");
    const reason = page.getByText(/A long reason/u).element();
    expect(getComputedStyle(reason).webkitLineClamp).toBe("2");
  });

  it("should_wrap_a_long_unbroken_token_inside_a_narrow_container", async () => {
    await renderWithProviders(
      <Stack direction="row" gap="sm" wrap>
        <div data-testid="narrow" style={{ width: NARROW_PX }}>
          <Text tone="muted" size="sm" mono>
            Candidate SHA-256: {TOKEN}
          </Text>
          <Text>{`https://example.test/${TOKEN}`}</Text>
        </div>
      </Stack>,
    );

    const narrow = page.getByTestId("narrow").element();
    expect(narrow.scrollWidth).toBeLessThanOrEqual(NARROW_PX);
    for (const line of narrow.querySelectorAll<HTMLElement>("[data-slot=text]")) {
      expect(line.getBoundingClientRect().width).toBeLessThanOrEqual(NARROW_PX);
      expect(line.scrollWidth).toBeLessThanOrEqual(NARROW_PX);
    }
  });
});

const WIDE = { width: 1280, height: 800 } as const;
const PHONE = { width: 390, height: 800 } as const;
const RAIL_PX = 72;

function columnsOf(stack: HTMLElement): readonly string[] {
  return getComputedStyle(stack).gridTemplateColumns.split(" ");
}

describe("Stack columns", () => {
  afterEach(() => page.viewport(WIDE.width, WIDE.height));

  it("should_lay_out_children_in_the_given_tracks_without_rules", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <Stack columns="4.5rem 1.15fr 1fr" gap="lg">
        <Text>Pages</Text>
        <Text>Raster</Text>
        <Text>Text</Text>
      </Stack>,
    );

    const stack = document.querySelector<HTMLElement>("[data-slot=stack]");
    if (stack === null) throw new Error("No stack.");
    const tracks = columnsOf(stack);
    expect(tracks).toHaveLength(3);
    expect(tracks[0]).toBe(`${String(RAIL_PX)}px`);
    const cells = [...stack.children].map((cell) => getComputedStyle(cell));
    expect(cells.every((cell) => cell.borderInlineStartWidth === "0px")).toBe(true);
  });

  it("should_spread_children_over_a_count_of_equal_columns_and_stack_them_on_a_phone", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <Stack columns={2}>
        <Text>Crop</Text>
        <Text>Rows</Text>
      </Stack>,
    );
    const stack = document.querySelector<HTMLElement>("[data-slot=stack]");
    if (stack === null) throw new Error("No stack.");
    expect(columnsOf(stack)).toHaveLength(2);

    await page.viewport(PHONE.width, PHONE.height);

    await expect.poll(() => columnsOf(stack)).toHaveLength(1);
  });
});

describe("Stack label", () => {
  it("should_name_a_labeled_stack_as_a_group", async () => {
    await renderWithProviders(
      <Stack label="Parcel actions">
        <Text>Ready</Text>
      </Stack>,
    );

    await expect.element(page.getByRole("group", { name: "Parcel actions" })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });
});

describe("Preformatted", () => {
  it("should_keep_lines_and_scroll_inside_its_height", async () => {
    await renderWithProviders(
      <Preformatted label="Compiled page" maxHeight={160}>
        {TRANSCRIPT}
      </Preformatted>,
    );

    const block = page.getByRole("region", { name: "Compiled page" }).element();
    expect(block.getBoundingClientRect().height).toBeLessThanOrEqual(160);
    expect(block.scrollHeight).toBeGreaterThan(block.clientHeight);
    expect(block.textContent).toContain("Line 1\nLine 2");
    expect(await axeViolations()).toEqual([]);
  });

  it("should_set_the_text_in_the_sans_font_when_asked", async () => {
    await renderWithProviders(
      <Preformatted label="Raw markdown" font="sans">
        {TRANSCRIPT}
      </Preformatted>,
    );

    const block = page.getByRole("region", { name: "Raw markdown" }).element();
    expect(getComputedStyle(block).fontFamily).not.toMatch(/mono/i);
    expect(getComputedStyle(block).whiteSpace).toBe("pre-wrap");
  });
});

const CANDIDATES = [
  {
    id: 7,
    title: "Harbor rules, second edition",
    meta: "rules.example.test",
    quote: "Each order ships two boxes at the start of a month.",
    status: <Status label="New" tone="info" />,
  },
  { id: 8, title: "Harbor FAQ", meta: "faq.example.test" },
];

describe("ItemList", () => {
  it("should_list_rows_with_their_slots_and_link_the_title", async () => {
    const screen = page;
    await renderWithProviders(
      <ItemList
        label="Candidates"
        items={CANDIDATES.map((row) => ({ ...row, href: `/candidates/${String(row.id)}` }))}
      />,
    );

    const list = screen.getByRole("list", { name: "Candidates" });
    await expect.element(list).toBeVisible();
    expect(list.element().querySelectorAll("[data-slot=item-list-item]").length).toBe(2);
    await expect
      .element(screen.getByRole("link", { name: "Harbor rules, second edition" }))
      .toHaveAttribute("href", "/candidates/7");
    await expect.element(screen.getByText("rules.example.test")).toBeVisible();
    expect(
      screen
        .getByText(/Each order ships/u)
        .element()
        .closest("blockquote"),
    ).not.toBeNull();
    await expect.element(screen.getByText("New")).toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_mark_the_live_row_with_an_accent_bar_and_tone_others_by_their_tone", async () => {
    await renderWithProviders(
      <ItemList
        label="Revisions"
        items={[
          { id: 1, title: "Revision 3", tone: "accent" },
          { id: 2, title: "Revision 2", tone: "danger" },
          { id: 3, title: "Revision 1" },
        ]}
      />,
    );

    const rows = [...document.querySelectorAll<HTMLElement>("[data-slot=item-list-item]")];
    expect(rows.map((row) => row.dataset["tone"])).toEqual(["accent", "danger", undefined]);
    const [live, failed, plain] = rows.map((row) => getComputedStyle(row));
    expect(live?.boxShadow).not.toBe("none");
    expect(plain?.boxShadow).toBe("none");
    const title = (row: HTMLElement | undefined) =>
      getComputedStyle(row?.querySelector("[data-slot=item-list-title]") ?? document.body).color;
    expect(title(rows[1])).not.toBe(title(rows[2]));
    expect(failed).toBeDefined();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_show_loading_rows_then_the_empty_copy", async () => {
    await renderWithProviders(
      <div>
        <ItemList label="Loading candidates" items={undefined} />
        <ItemList label="Candidates" items={[]} empty="The queue is clear." />
      </div>,
    );

    await expect
      .element(page.getByRole("list", { name: "Loading candidates" }))
      .toHaveAttribute("aria-busy", "true");
    await expect.element(page.getByText("The queue is clear.")).toBeVisible();
  });

  it("should_put_the_meta_line_under_the_title_when_asked", async () => {
    await renderWithProviders(
      <ItemList label="Revisions" items={CANDIDATES} metaPlacement="below" />,
    );

    const row = page.getByRole("list", { name: "Revisions" }).element().firstElementChild;
    const title = row?.querySelector("[data-slot=item-list-title]");
    const meta = row?.querySelector("[data-slot=item-list-meta]");
    if (!(title instanceof HTMLElement) || !(meta instanceof HTMLElement))
      throw new Error("No row.");
    expect(meta.getBoundingClientRect().top).toBeGreaterThan(title.getBoundingClientRect().top);
  });
});

function Review() {
  const [version, setVersion] = useState(1);
  const [reason, setReason] = useState("");
  const guard = useChangedSince(`table:${String(version)}`, reason !== "");
  return (
    <div>
      <label>
        Reason
        <textarea value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <button type="button" onClick={() => setVersion((current) => current + 1)}>
        Refetch
      </button>
      <ChangedNotice guard={guard} />
      <Button disabled={guard.changed}>Accept table</Button>
    </div>
  );
}

describe("ChangedNotice", () => {
  it("should_warn_and_hold_the_decision_when_the_subject_changes_after_typing_began", async () => {
    await renderWithProviders(<Review />);

    await page.getByRole("button", { name: "Refetch" }).click();
    expect(page.getByText("This changed since you started").query()).toBeNull();
    await page.getByLabelText("Reason").fill("Matches the scan");
    await page.getByRole("button", { name: "Refetch" }).click();

    await expect.element(page.getByText("This changed since you started")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Accept table" })).toBeDisabled();
    expect(await axeViolations()).toEqual([]);
    await page.getByRole("button", { name: "Continue with the current version" }).click();
    expect(page.getByText("This changed since you started").query()).toBeNull();
    await expect.element(page.getByRole("button", { name: "Accept table" })).toBeEnabled();
  });
});
