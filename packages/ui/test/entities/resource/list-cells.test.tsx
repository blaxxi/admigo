import type { Admin } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { Cell } from "../../../src/entities/resource";
import { axeViolations } from "../../axe";
import { createTestAdmin, customer } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const MOBILE = "+16078557250";
const WORK = "+442079460001";
const HOME = "+442079460002";
const PHONES = [
  { label: "mobile", number: MOBILE },
  { label: "work", number: WORK },
  { label: "home", number: HOME },
];
const SOCIALS = [
  { network: "github", url: "https://github.com/amara" },
  { network: "website", url: "https://amara.dev/" },
];
const MARK_ID = "github-mark";

function GithubMark({ variant }: { readonly variant?: "default" | "mono" }) {
  return <svg data-testid={MARK_ID} data-variant={variant} />;
}

function cell(admin: Admin, name: string, record: Readonly<Record<string, unknown>>) {
  const def = admin.resource("customers").def;
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`customers has no ${name} field`);
  return <Cell def={def} field={field} record={record} />;
}

describe("list cells", () => {
  it("should_show_the_first_phone_formatted_with_its_label_and_count_the_rest", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      cell(admin, "phones", customer(1, { phones: PHONES })),
      {
        admin,
      },
    );

    await expect.element(screen.getByRole("link", { name: "(607) 855-7250" })).toBeVisible();
    await expect.element(screen.getByText("Mobile", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("+2")).toBeVisible();
  });

  it("should_list_every_phone_in_a_hover_card", async () => {
    const admin = createTestAdmin();
    const screen = await renderWithProviders(
      cell(admin, "phones", customer(1, { phones: PHONES })),
      {
        admin,
      },
    );

    const more = document.querySelector<HTMLElement>('[data-slot="more-items"]');
    if (more === null) throw new Error("The cell shows no +N badge.");
    await userEvent.hover(more);

    const items = () =>
      document.querySelectorAll('[data-slot="hover-card-content"] [data-slot="list-item"]');
    await expect.poll(() => items().length).toBe(3);
    await expect.element(screen.getByRole("link", { name: "+44 20 7946 0001" })).toBeVisible();
  });

  it("should_mark_a_social_link_with_its_brand_and_show_the_handle", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      cell(admin, "socials", customer(1, { socials: SOCIALS })),
      {
        admin,
        settings: { marks: { "customers.socials.network": { github: { icon: GithubMark } } } },
      },
    );

    const link = screen.getByRole("link", { name: "@amara, opens in a new tab" });
    await expect.element(link).toHaveAttribute("href", "https://github.com/amara");
    await expect.element(link).toHaveAttribute("target", "_blank");
    await expect.element(screen.getByRole("img", { name: "Github" })).toBeVisible();
    expect(document.querySelector(`[data-testid="${MARK_ID}"]`)).not.toBeNull();
  });

  it("should_stay_blank_with_a_spoken_label_when_the_list_is_empty", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(cell(admin, "phones", customer(1, { phones: [] })), {
      admin,
    });

    await expect.element(screen.getByText("Empty")).toBeInTheDocument();
  });
});

describe("value list cells", () => {
  const DOMAINS = ["cdn.example.test", "static.example.test", "img.example.test"];

  function domains(admin: Admin, format?: string) {
    const def = admin.resource("customers").def;
    const field = {
      name: "domains",
      type: "list" as const,
      label: "Domains",
      nullable: false,
      readOnly: true,
      required: false,
      items: {
        name: "domains",
        type: "string" as const,
        label: "Domain",
        nullable: false,
        readOnly: true,
        required: false,
        ...(format === undefined ? {} : { format }),
      },
    };
    return <Cell def={def} field={field} record={customer(1, { domains: DOMAINS })} />;
  }

  it("should_show_as_many_items_as_the_limit_in_mono_for_identifier_items", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(domains(admin, "identifier"), {
      admin,
      settings: { fields: { customers: { domains: { limit: 2 } } } },
    });

    const first = screen.getByText("cdn.example.test", { exact: true });
    await expect.element(first).toBeVisible();
    await expect.element(screen.getByText("static.example.test", { exact: true })).toBeVisible();
    expect(first.element().closest(".font-mono")).not.toBeNull();
    await expect.element(screen.getByText("+1")).toBeVisible();
  });

  it("should_keep_one_plain_item_without_a_limit", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(domains(admin), { admin });

    const first = screen.getByText("cdn.example.test", { exact: true });
    await expect.element(first).toBeVisible();
    expect(first.element().closest(".font-mono")).toBeNull();
    await expect.element(screen.getByText("+2")).toBeVisible();
  });
});

describe("flag list cells", () => {
  const MARKS = ["Owned", "Wants to test", "Tested"];

  function marks(admin: Admin, width: number) {
    const def = admin.resource("customers").def;
    const field = {
      name: "marks",
      type: "list" as const,
      label: "Marks",
      nullable: false,
      readOnly: true,
      required: false,
      items: {
        name: "mark",
        type: "string" as const,
        label: "Mark",
        nullable: false,
        readOnly: true,
        required: false,
      },
      derive: { flags: { owned: "Owned", wants: "Wants to test", tested: "Tested" } },
    };
    return (
      <div style={{ width }}>
        <Cell
          def={def}
          field={field}
          record={customer(1, { marks: MARKS, owned: true, wants: true, tested: true })}
        />
      </div>
    );
  }

  it("should_show_every_flag_that_fits", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(marks(admin, 480), { admin });

    await expect.element(screen.getByText("Tested", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("Wants to test", { exact: true })).toBeVisible();
    expect(document.querySelector('[data-slot="more-items"]')).toBeNull();
  });

  it("should_count_the_flags_that_do_not_fit", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(marks(admin, 120), { admin });

    await expect.element(screen.getByText("Owned", { exact: true })).toBeVisible();
    await expect
      .poll(() => document.querySelector('[data-slot="more-items"]')?.textContent)
      .toBe("+2");
  });

  it("should_show_each_flag_as_a_chip_when_the_field_asks_for_chips", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(marks(admin, 480), {
      admin,
      settings: { fields: { customers: { marks: { as: "chips" } } } },
    });

    await expect.element(screen.getByText("Wants to test", { exact: true })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="chips-cell"] [data-slot="tag"]')).toHaveLength(
      MARKS.length,
    );
    expect(document.querySelector('[data-slot="list-cell"]')).toBeNull();
  });
});

describe("unsafe list links", () => {
  it("should_show_a_script_url_as_text_when_a_list_item_links_to_it", async () => {
    const admin = createTestAdmin();
    const unsafe = [{ network: "website", url: "javascript:alert(1)" }];

    const screen = await renderWithProviders(
      cell(admin, "socials", customer(1, { socials: unsafe })),
      { admin },
    );

    await expect.element(screen.getByText(/alert\(1\)/)).toBeVisible();
    expect(screen.getByRole("link").query()).toBeNull();
  });
});

describe("list sections on a record", () => {
  it("should_list_every_item_with_copy_and_link_affordances_on_the_page", async () => {
    const record = customer(4, { phones: PHONES, socials: SOCIALS });
    const { screen } = await renderShell("/customers/4", {
      handlers: [lumen.record("customers", () => record), lumen.list("orders", [])],
    });

    const phones = screen.getByRole("heading", { name: "Phones" });
    await expect.element(phones).toBeVisible();
    const list = document.querySelectorAll('[data-slot="record-list"]');
    expect(list).toHaveLength(1);
    expect(list[0]?.querySelectorAll('[data-slot="list-item"]')).toHaveLength(3);
    expect(document.querySelector('[data-slot="contact-items"]')).not.toBeNull();
    await expect
      .element(screen.getByRole("button", { name: "Copy +44 20 7946 0002" }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByRole("link", { name: "amara.dev, opens in a new tab" }))
      .toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });
});

describe("record contact lists", () => {
  it("should_leave_out_a_contact_list_with_no_items", async () => {
    const record = customer(4, { phones: [], socials: [] });
    const { screen } = await renderShell("/customers/4", {
      handlers: [lumen.record("customers", () => record), lumen.list("orders", [])],
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    await expect
      .poll(() => document.querySelector('[data-slot="record-rail-panel"]'))
      .not.toBeNull();

    expect(document.querySelector('[data-slot="contact-items"]')).toBeNull();
    expect(screen.getByText("Socials").query()).toBeNull();
  });
});
