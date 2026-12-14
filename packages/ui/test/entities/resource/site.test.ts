import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import type { ResourceDef } from "@admigo/core";
import { faviconUrl, recordSite, siteDomain } from "../../../src/entities/resource/model/site";

const BASE = { nullable: true, readOnly: true, required: false } as const;

function field(name: string, type: FieldDef["type"] = "string"): FieldDef {
  return { ...BASE, name, label: name, type };
}

describe("siteDomain", () => {
  it("should_read_the_host_of_a_url_field_without_www", () => {
    expect(siteDomain(field("shop_url", "url"), "https://www.example.com/item/123")).toBe(
      "example.com",
    );
  });

  it("should_read_a_domain_value_of_a_website_field", () => {
    expect(siteDomain(field("website"), "example.org")).toBe("example.org");
  });

  it("should_resolve_a_platform_enum_value_to_its_dot_com_site", () => {
    const platform = { ...field("platform", "enum"), enumValues: ["example", "sample"] };

    expect(siteDomain(platform, "example")).toBe("example.com");
    expect(siteDomain(platform, "sample")).toBe("sample.com");
  });

  it("should_not_take_a_generic_word_for_a_site", () => {
    expect(siteDomain(field("platform"), "web")).toBeUndefined();
    expect(siteDomain(field("source"), "import")).toBeUndefined();
  });

  it("should_leave_fields_that_do_not_name_a_site", () => {
    expect(siteDomain(field("brand"), "acme")).toBeUndefined();
    expect(siteDomain(field("notes"), "see https://example.org")).toBeUndefined();
  });

  it("should_use_the_configured_domain_of_a_field", () => {
    const setting = { domain: (value: unknown) => `${String(value)}.example` };

    expect(siteDomain(field("vendor"), "north", setting)).toBe("north.example");
  });

  it("should_show_no_site_when_the_field_is_switched_off", () => {
    expect(siteDomain(field("website"), "example.org", false)).toBeUndefined();
  });
});

describe("faviconUrl", () => {
  it("should_load_nothing_when_no_provider_is_configured", () => {
    expect(faviconUrl(undefined, "example.com")).toBeUndefined();
  });

  it("should_ask_google_for_the_domain_when_the_google_preset_is_chosen", () => {
    expect(faviconUrl("google", "example.com")).toBe(
      "https://www.google.com/s2/favicons?domain=example.com&sz=32",
    );
  });

  it("should_use_a_configured_provider", () => {
    expect(faviconUrl((domain) => `/icons/${domain}.png`, "example.com")).toBe(
      "/icons/example.com.png",
    );
  });

  it("should_load_nothing_when_favicons_are_off", () => {
    expect(faviconUrl(false, "example.com")).toBeUndefined();
  });
});

describe("recordSite", () => {
  function provider(fields: readonly FieldDef[]): ResourceDef {
    return {
      name: "providers",
      label: "Providers",
      path: "/providers",
      idField: "id",
      fields: [field("id"), field("name"), ...fields],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    };
  }

  it("should_read_the_site_of_a_record_from_its_website_field", () => {
    const def = provider([field("website", "url")]);

    expect(recordSite(def, { id: "1", website: "https://www.wizzair.com/en" })).toBe("wizzair.com");
  });

  it("should_read_the_site_of_a_record_from_the_configured_field_or_function", () => {
    const def = provider([field("host")]);

    expect(recordSite(def, { id: "1", host: "ryanair.com" }, "host")).toBe("ryanair.com");
    expect(
      recordSite(def, { id: "1", name: "Jet2" }, (record) => `${String(record["name"])}.com`),
    ).toBe("jet2.com");
  });

  it("should_not_take_a_source_or_platform_value_for_the_record_own_site", () => {
    const def = provider([field("source"), field("platform")]);

    expect(recordSite(def, { id: "1", source: "partner", platform: "market" })).toBeUndefined();
  });
});
