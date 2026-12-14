import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;
type Row = Record<string, unknown>;

const COVER = "https://example.com/manual.png";
const CITATIONS = [
  { id: "c1", title: "Manual", pages: "4", cover: COVER, locale: "en", year: 2018 },
  { id: "c2", title: "Manual", pages: "7", cover: COVER, locale: "en", year: 2018 },
  { id: "c3", title: "Errata", pages: "1", locale: "de", year: 2020 },
];
const GONE = "c9";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

const CITED: FieldDef = field("citation_ids", "list", {
  label: "Cited evidence",
  items: field("citation_id", "string", { label: "Citation" }),
  options: { kind: "record", path: "available_citations", valueField: "id", labelField: "title" },
  picker: { label: "{title} · page {pages}" },
});

function guidesAdmin(cited: FieldDef = CITED) {
  return createTestAdmin([], {
    resources: {
      guides: {
        label: "Guides",
        path: "/guides",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [
          field("id", "integer", { readOnly: true }),
          field("content", "object", {
            label: "Content",
            fields: [
              field("steps", "list", {
                label: "Steps",
                items: field("step", "object", {
                  label: "Step",
                  fields: [field("say", "string", { label: "Say", format: "multiline" }), cited],
                }),
              }),
            ],
          }),
          field("available_citations", "list", {
            readOnly: true,
            items: field("citation", "object", {
              fields: [
                field("id", "string"),
                field("title", "string"),
                field("pages", "string"),
                field("cover", "string"),
                field("locale", "string"),
                field("year", "integer"),
              ],
            }),
          }),
        ],
      },
    },
  });
}

function guide(citations: readonly string[]): Row {
  return {
    id: 1,
    content: { steps: [{ say: "Deal five cards", citation_ids: citations }] },
    available_citations: CITATIONS,
  };
}

async function guideForm(onSubmit: Submit, record: Row, cited?: FieldDef) {
  const admin = guidesAdmin(cited);
  return renderWithProviders(
    <RecordForm
      form={admin.resource("guides").form("update")}
      record={record}
      recordId={1}
      idField="id"
      fieldLabel={(shown) => shown.label}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      resource="guides"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

describe("record options inside list items", () => {
  it("should_offer_the_record_list_inside_a_nested_item", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, guide(["c1"]));

    const cited = screen.getByRole("group", { name: "Cited evidence" });
    await expect.element(cited.getByRole("checkbox", { name: "Manual · page 4" })).toBeChecked();
    await cited.getByRole("checkbox", { name: "Errata · page 1" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]["content"]).toEqual({
      steps: [{ say: "Deal five cards", citation_ids: ["c1", "c3"] }],
    });
  });

  it("should_flag_a_chosen_value_the_record_no_longer_offers", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, guide(["c1", GONE]));

    const cited = screen.getByRole("group", { name: "Cited evidence" });
    await expect.element(cited.getByText(`${GONE} is no longer available`)).toBeVisible();
    await cited.getByRole("button", { name: `Remove ${GONE}` }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]["content"]).toEqual({
      steps: [{ say: "Deal five cards", citation_ids: ["c1"] }],
    });
  });

  it("should_start_a_new_item_on_the_first_option_when_asked", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const first: FieldDef = {
      ...CITED,
      options: {
        kind: "record",
        path: "available_citations",
        valueField: "id",
        labelField: "title",
        preselect: "first",
      },
    };
    const screen = await guideForm(onSubmit, guide(["c3"]), first);

    await screen.getByRole("button", { name: "Add step" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]["content"]).toEqual({
      steps: [{ say: "Deal five cards", citation_ids: ["c3"] }, { citation_ids: ["c1"] }],
    });
  });

  it("should_show_a_picture_and_a_detail_line_on_each_option", async () => {
    const rich: FieldDef = {
      ...CITED,
      options: {
        kind: "record",
        path: "available_citations",
        valueField: "id",
        labelField: "title",
        imageField: "cover",
        descriptionField: "{locale|upper} · {year}",
      },
    };
    const screen = await guideForm(async () => undefined, guide([]), rich);

    const cited = screen.getByRole("group", { name: "Cited evidence" });
    await expect
      .element(cited.getByRole("checkbox", { name: "Manual · page 4" }))
      .toHaveAccessibleDescription("EN · 2018");
    const pictures = [
      ...document.querySelectorAll<HTMLImageElement>('[data-slot="option-check"] img'),
    ];
    expect(pictures.map((picture) => picture.src)).toEqual([COVER, COVER]);
  });

  it("should_show_the_detail_line_in_a_single_choice_too", async () => {
    const lead = field("lead_id", "string", {
      label: "Lead evidence",
      nullable: true,
      options: {
        kind: "record",
        path: "available_citations",
        valueField: "id",
        labelField: "title",
        descriptionField: "{locale|upper} · {year}",
      },
    });
    const screen = await guideForm(async () => undefined, guide([]), lead);

    await screen.getByRole("combobox", { name: "Lead evidence" }).click();

    await expect
      .element(screen.getByRole("option", { name: /Errata/ }))
      .toHaveTextContent("ErrataDE · 2020");
  });

  it("should_offer_the_empty_text_as_the_first_choice_of_an_optional_select", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const lead = field("lead_id", "string", {
      label: "Lead evidence",
      nullable: true,
      emptyText: "Any evidence",
      options: { kind: "record", path: "available_citations", labelField: "title" },
      picker: { label: "{title} · page {pages}" },
    });
    const record = guide([]);
    const steps = [{ say: "Deal five cards", citation_ids: [], lead_id: "c3" }];
    const screen = await guideForm(onSubmit, { ...record, content: { steps } }, lead);

    const select = screen.getByRole("combobox", { name: "Lead evidence" });
    await expect.element(select).toHaveTextContent("Errata · page 1");
    await select.click();
    const options = screen.getByRole("option");
    await expect.element(options.first()).toHaveTextContent("Any evidence");
    await options.first().click();
    await expect.element(select).toHaveTextContent("Any evidence");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]["content"]).toEqual({
      steps: [{ say: "Deal five cards", citation_ids: [], lead_id: null }],
    });
  });
});

describe("long option labels", () => {
  it("should_show_long_option_labels_in_full_one_per_line", async () => {
    const long: FieldDef = {
      ...CITED,
      picker: { label: "{title} — English handbook with the solo variant · page {pages}" },
    };
    const screen = await guideForm(async () => undefined, guide(["c1"]), long);

    const cited = screen.getByRole("group", { name: "Cited evidence" });
    await expect
      .element(cited.getByRole("checkbox", { name: /Errata — English handbook/ }))
      .toBeVisible();
    const labels = [...cited.element().querySelectorAll<HTMLElement>('[data-slot="option-label"]')];
    expect(labels.length).toBe(CITATIONS.length);
    expect(labels.every((label) => label.scrollWidth <= label.clientWidth)).toBe(true);
    const lefts = new Set(labels.map((label) => Math.round(label.getBoundingClientRect().left)));
    expect(lefts.size).toBe(1);
  });
});

describe("unavailable option wording", () => {
  it("should_name_an_unavailable_value_by_its_saved_label_with_the_configured_copy", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const worded: FieldDef = {
      ...CITED,
      picker: {
        label: "{title} · page {pages}",
        unavailable: {
          text: "{label} is no longer available in the current sources.",
          remove: "Remove unavailable evidence",
          from: { path: "draft_revision.citations", labelField: "title" },
        },
      },
    };
    const record = {
      ...guide(["c1", GONE]),
      draft_revision: { citations: [{ id: GONE, title: "Old handbook · page 3" }] },
    };
    const screen = await guideForm(onSubmit, record, worded);

    const cited = screen.getByRole("group", { name: "Cited evidence" });
    await expect
      .element(
        cited.getByText("Old handbook · page 3 is no longer available in the current sources."),
      )
      .toBeVisible();
    await cited.getByRole("button", { name: "Remove unavailable evidence" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]["content"]).toEqual({
      steps: [{ say: "Deal five cards", citation_ids: ["c1"] }],
    });
  });
});
