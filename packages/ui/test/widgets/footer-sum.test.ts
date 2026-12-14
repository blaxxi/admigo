import { describe, expect, it } from "vitest";
import { sumUnderColumn } from "../../src/widgets/resource-table/model/aggregates";

const COLUMNS = ["type", "vehicle", "cost"];

describe("footer sum placement", () => {
  it("should_align_the_sum_under_its_column_when_columns_follow_it", () => {
    expect(sumUnderColumn(COLUMNS, "vehicle")).toBe(true);
  });

  it("should_place_the_sum_beside_the_pager_when_its_column_is_last", () => {
    expect(sumUnderColumn(COLUMNS, "cost")).toBe(false);
  });
});
