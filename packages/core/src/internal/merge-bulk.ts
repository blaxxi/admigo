import type { BulkResult } from "../model/index.js";

export function mergeBulk(results: readonly BulkResult[]): BulkResult {
  return {
    succeeded: results.flatMap((result) => result.succeeded),
    failed: results.flatMap((result) => result.failed),
    unconfirmed: results.flatMap((result) => result.unconfirmed),
  };
}
