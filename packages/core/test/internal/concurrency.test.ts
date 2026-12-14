import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "../../src/internal/map-with-concurrency.js";

const LIMIT = 2;

describe("mapWithConcurrency", () => {
  it("should_keep_the_input_order_and_never_run_more_than_the_limit_at_once", async () => {
    let running = 0;
    let peak = 0;
    const results = await mapWithConcurrency([1, 2, 3, 4, 5], LIMIT, async (item) => {
      running += 1;
      peak = Math.max(peak, running);
      await Promise.resolve();
      running -= 1;
      return item * 10;
    });

    expect(results).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBe(LIMIT);
  });

  it("should_reject_with_the_first_error_and_start_no_queued_task", async () => {
    const started: number[] = [];
    const failure = new Error("first");

    await expect(
      mapWithConcurrency([1, 2, 3, 4], 1, async (item) => {
        started.push(item);
        if (item === 2) throw failure;
        return item;
      }),
    ).rejects.toBe(failure);
    expect(started).toEqual([1, 2]);
  });

  it("should_resolve_an_empty_list_without_running_the_task", async () => {
    await expect(
      mapWithConcurrency([], LIMIT, () => Promise.reject(new Error("ran"))),
    ).resolves.toEqual([]);
  });
});
