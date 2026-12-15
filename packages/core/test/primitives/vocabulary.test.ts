import { describe, expect, it } from "vitest";
import { binaryType } from "../../src/openapi/field-type.js";
import { oneValueIssues } from "../../src/config/validate/one-value.js";
import { isEventDateName } from "../../src/primitives/vocabulary.js";
import { makeField, makeResource } from "../factories.js";

const BINARY = { type: "string", format: "binary" };

describe("field vocabulary", () => {
  it.each(["image", "photos", "coverImage", "profile_picture", "icon"])(
    "should_upload_%s_as_an_image",
    (name) => {
      expect(binaryType(name, BINARY)).toBe("image");
    },
  );

  it.each(["contract", "image_count", "attachment"])("should_upload_%s_as_a_file", (name) => {
    expect(binaryType(name, BINARY)).toBe("file");
  });

  it.each([
    ["externalId", 1],
    ["gtin", 1],
    ["vin", 0],
  ])("should_warn_about_a_title_made_of_%s_only_when_it_names_a_code", (name, count) => {
    const fields = [
      makeField({ name }),
      makeField({ name: "title", derive: { template: `{${name}}` } }),
    ];

    const issues = oneValueIssues(makeResource({ name: "orders", titleField: "title", fields }));

    expect(issues.filter(({ code }) => code === "resource.codeTitle")).toHaveLength(count);
  });

  it.each(["placed_on", "orderedAt", "issued_on", "paid_at", "shipped_at", "payment_received_on"])(
    "should_read_%s_as_the_date_of_the_record_event",
    (name) => {
      expect(isEventDateName(name)).toBe(true);
    },
  );

  it.each(["created_at", "updated_on", "deleted_at", "due_on", "starts_at", "placed", "birthday"])(
    "should_not_read_%s_as_the_date_of_the_record_event",
    (name) => {
      expect(isEventDateName(name)).toBe(false);
    },
  );
});
