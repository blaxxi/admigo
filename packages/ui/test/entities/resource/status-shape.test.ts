import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { captioned, ofTotal, statusShape } from "../../../src/entities/resource/model/status-shape";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

function resource(fields: readonly FieldDef[], extra: Partial<ResourceDef> = {}): ResourceDef {
  return {
    name: "things",
    label: "Things",
    path: "/things",
    idField: "id",
    fields: [field("id", "string"), ...fields],
    operations: { list: true, get: false, create: false, update: false, delete: false },
    ...extra,
  };
}

describe("status shape", () => {
  it("should_read_label_and_value_rows_as_facts", () => {
    const shape = statusShape(resource([field("label", "string"), field("value", "string")]));

    expect(shape).toEqual({ kind: "facts", label: "label", value: "value" });
  });

  it("should_pair_a_counter_with_its_cap_on_a_monitor", () => {
    const shape = statusShape(
      resource([
        field("name", "string"),
        field("state", "enum", { enumValues: ["on", "off"] }),
        field("callsToday", "integer"),
        field("dailyCap", "integer"),
        field("lastError", "string"),
        field("lastErrorAt", "datetime"),
      ]),
    );

    expect(shape).toEqual({
      kind: "monitor",
      title: "name",
      state: "state",
      usage: [{ count: "callsToday", cap: "dailyCap" }],
      counters: [],
      error: "lastError",
      times: ["lastErrorAt"],
      details: [],
    });
  });

  it("should_keep_counters_without_a_cap_as_counters", () => {
    const shape = statusShape(
      resource(
        [
          field("name", "string"),
          field("searches24h", "integer"),
          field("blocked24h", "integer"),
          field("lastSuccessAt", "datetime"),
        ],
        { idField: "id" },
      ),
    );

    expect(shape).toMatchObject({
      kind: "monitor",
      usage: [],
      counters: ["searches24h", "blocked24h"],
      times: ["lastSuccessAt"],
    });
  });

  it("should_read_breakdown_rows_as_tiles", () => {
    const shape = statusShape(
      resource([
        field("status", "enum", { enumValues: ["verified", "unverified"] }),
        field("by", "string"),
        field("stops", "integer"),
        field("share", "number"),
      ]),
    );

    expect(shape).toEqual({
      kind: "tiles",
      labels: ["status", "by"],
      value: "stops",
      rest: ["share"],
    });
  });
});

describe("of total", () => {
  it.each([
    ["0 of 34 (0 %)", { value: 0, total: 34 }],
    ["12 of 450", { value: 12, total: 450 }],
    ["1,204 of 2,000 (60%)", { value: 1204, total: 2000 }],
    ["9 of 201 (4.5 %)", { value: 9, total: 201 }],
    ["1 234 of 5 000", { value: 1234, total: 5000 }],
  ])("should_read_%s_as_a_share", (text, expected) => {
    expect(ofTotal(text)).toEqual(expected);
  });

  it.each(["2026-11-30 (54 prices)", "of 3", "Lisbon", ""])("should_leave_%s_as_text", (text) => {
    expect(ofTotal(text)).toBeUndefined();
  });
});

const HOSTILE_LENGTH = 20_000;
const FAST_MS = 50;

function timed<T>(run: () => T): { readonly result: T; readonly ms: number } {
  const start = performance.now();
  const result = run();
  return { result, ms: performance.now() - start };
}

describe("hostile values", () => {
  it.each([
    ["digits and spaces", `1${" ".repeat(HOSTILE_LENGTH)}x`],
    ["spaced digits", `${"1 ".repeat(HOSTILE_LENGTH)}x`],
    ["a long share", `1 of ${"1,".repeat(HOSTILE_LENGTH)}x`],
  ])("should_leave_%s_unmatched_quickly", (_, text) => {
    const { result, ms } = timed(() => ofTotal(text));

    expect(result).toBeUndefined();
    expect(ms).toBeLessThan(FAST_MS);
  });

  it.each([
    ["spaces before no caption", `a${" ".repeat(HOSTILE_LENGTH)}x`],
    ["open captions", `a ${"(".repeat(HOSTILE_LENGTH)}`],
    ["words and spaces", `${"a ".repeat(HOSTILE_LENGTH)}(x`],
  ])("should_find_no_caption_in_%s_quickly", (_, text) => {
    const { result, ms } = timed(() => captioned(text));

    expect(result).toBeUndefined();
    expect(ms).toBeLessThan(FAST_MS);
  });
});

describe("captioned", () => {
  it("should_split_a_trailing_parenthesis_into_a_caption", () => {
    expect(captioned("2026-11-30 (54 prices)")).toEqual({
      text: "2026-11-30",
      caption: "54 prices",
    });
  });

  it.each(["Lisbon", "(54 prices)", "a (b) c"])("should_leave_%s_whole", (text) => {
    expect(captioned(text)).toBeUndefined();
  });
});
