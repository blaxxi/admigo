import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { BUILT_IN_KINDS } from "../../../src/app/kinds";
import { composeKinds, kindFormat, kindText } from "../../../src/shared/config/kinds";
import { createFormatters } from "../../../src/shared/i18n/formatters";

const KINDS = composeKinds([], BUILT_IN_KINDS);
const FIXED = createFormatters({
  locale: "en",
  currency: "EUR",
  browser: ["en-US"],
  format: { timeZone: "UTC", date: "dd.MM.yyyy", dateTime: "dd.MM.yyyy HH:mm", hour12: false },
});
const CLOCK = createFormatters({
  locale: "en",
  currency: "EUR",
  browser: ["en-US"],
  format: { locale: "en-US", timeZone: "UTC", hour12: false },
});

function textOf(name: string, value: string, format = FIXED): string | undefined {
  const field: FieldDef = {
    name: "at",
    label: "At",
    type: name === "date" ? "date" : "datetime",
    nullable: false,
    readOnly: false,
    required: false,
  };
  const kind = KINDS.find((parts) => parts.name === name);
  return kindText(kind, value, field, kindFormat(format, "orders"));
}

describe("built-in date kind text", () => {
  it("should_write_a_date_with_the_configured_date_pattern", () => {
    expect(textOf("date", "2026-03-05")).toBe("05.03.2026");
  });

  it("should_write_a_moment_with_the_configured_date_time_pattern", () => {
    expect(textOf("datetime", "2026-03-05T14:30:00Z")).toBe("05.03.2026 14:30");
  });

  it("should_write_a_moment_by_the_configured_clock", () => {
    expect(textOf("datetime", "2026-03-05T14:30:00Z", CLOCK)).toBe("Mar 5, 2026, 14:30");
  });
});
