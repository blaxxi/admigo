import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { withFieldPresentation } from "../../../src/features/filter-list/ui/field-filters";
import type { FaviconProvider, FieldSettings } from "../../../src/shared/config";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const BROKEN = "data:image/png;base64,AAAA";

const PLATFORM: FieldDef = {
  name: "platform",
  label: "Platform",
  type: "enum",
  enumValues: ["example", "sample"],
  enumLabels: { example: "Example", sample: "Sample" },
  nullable: false,
  readOnly: true,
  required: true,
};

async function shown(
  value: string,
  favicons?: FaviconProvider | false,
  fields?: FieldSettings,
  field: FieldDef = PLATFORM,
) {
  const admin = createTestAdmin();
  return renderWithProviders(
    <span data-testid="value" className="block w-60">
      <Cell
        def={admin.resource("orders").def}
        field={field}
        record={{ ...order(1), [field.name]: value }}
      />
    </span>,
    {
      admin,
      settings: {
        ...(favicons === undefined ? {} : { favicons }),
        ...(fields === undefined ? {} : { fields }),
      },
    },
  );
}

function icon(): HTMLImageElement | null {
  return document.querySelector<HTMLImageElement>('[data-slot="site-icon"]');
}

describe("site favicons", () => {
  it("should_show_the_site_favicon_instead_of_the_hue_dot_for_a_platform_value", async () => {
    const asked: string[] = [];
    await shown("example", (domain) => {
      asked.push(domain);
      return PIXEL;
    });

    await expect.poll(icon).not.toBeNull();
    expect(asked).toContain("example.com");
    expect(icon()?.loading).toBe("lazy");
    expect(document.querySelector('[data-slot="hue-dot"]')).toBeNull();
  });

  it("should_fall_back_to_the_hue_dot_when_the_favicon_fails", async () => {
    await shown("sample", () => BROKEN);

    await expect.poll(() => document.querySelector('[data-slot="hue-dot"]')).not.toBeNull();
    expect(icon()).toBeNull();
  });

  it("should_request_no_favicon_when_no_provider_is_configured", async () => {
    await shown("example");

    await expect.poll(() => document.querySelector('[data-slot="hue-dot"]')).not.toBeNull();
    expect(icon()).toBeNull();
  });

  it("should_keep_the_hue_dot_when_favicons_are_off", async () => {
    await shown("example", false);

    await expect.poll(() => document.querySelector('[data-slot="hue-dot"]')).not.toBeNull();
    expect(icon()).toBeNull();
  });

  it("should_use_the_configured_domain_of_a_field", async () => {
    const asked: string[] = [];
    const vendor: FieldDef = { ...PLATFORM, name: "vendor", enumValues: ["north"] };
    await shown(
      "north",
      (domain) => {
        asked.push(domain);
        return PIXEL;
      },
      { orders: { vendor: { site: { domain: (value) => `${String(value)}.example` } } } },
      vendor,
    );

    await expect.poll(icon).not.toBeNull();
    expect(asked).toContain("north.example");
  });
});

describe("site favicons in filters", () => {
  it("should_give_a_site_valued_filter_option_the_site_favicon", async () => {
    const admin = createTestAdmin();
    const def = { ...admin.resource("orders").def, fields: [PLATFORM] };
    const [platform] = withFieldPresentation(
      def,
      [{ id: "platform", label: "Platform", options: [{ value: "example", label: "Example" }] }],
      {},
      {} as never,
      () => "",
      (field, value) => (field.name === "platform" ? `${String(value)}.com` : undefined),
    );
    await renderWithProviders(<span>{platform?.options?.[0]?.icon}</span>, {
      admin,
      settings: { favicons: () => PIXEL },
    });

    await expect.poll(icon).not.toBeNull();
  });
});
