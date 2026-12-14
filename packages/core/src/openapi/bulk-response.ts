import { z } from "zod";
import type { Id, BulkResult } from "../model/index.js";
import { AdminError } from "../errors.js";
import { kindForStatus } from "./errors.js";
import type { ErrorFormat } from "./mapping-types.js";

const NOT_REPORTED = "Not reported by the server";

const idSchema = z.union([z.string(), z.number()]);

const bulkResponseSchema = z.object({
  succeeded: z.array(idSchema),
  failed: z.array(
    z.object({ id: idSchema, message: z.string(), status: z.number().int().optional() }),
  ),
});

type FailedRow = z.infer<typeof bulkResponseSchema>["failed"][number];

function rowError({ message, status }: FailedRow, format: ErrorFormat): AdminError {
  if (status === undefined) return new AdminError("validation", message);
  return new AdminError(kindForStatus(status, format), message, { status });
}

export function parseBulkResponse(body: unknown, format: ErrorFormat): BulkResult {
  const parsed = bulkResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new AdminError("server", "Bulk response is malformed", {
      cause: parsed.error,
      delivery: "sent",
    });
  }
  return {
    succeeded: parsed.data.succeeded,
    failed: parsed.data.failed.map((row) => ({ id: row.id, error: rowError(row, format) })),
    unconfirmed: [],
  };
}

function unreportedError(): AdminError {
  return new AdminError("server", NOT_REPORTED, { delivery: "answered" });
}

export function reconcileSentIds(result: BulkResult, sent: readonly Id[]): BulkResult {
  const sentKeys = new Set(sent.map(String));
  const wasSent = (id: Id) => sentKeys.has(String(id));
  const succeeded = result.succeeded.filter(wasSent);
  const failed = result.failed.filter(({ id }) => wasSent(id));
  const reported = new Set([...succeeded, ...failed.map(({ id }) => id)].map(String));
  const unreported = sent.filter((id) => !reported.has(String(id)));
  return {
    succeeded,
    failed,
    unconfirmed: [
      ...result.unconfirmed,
      ...unreported.map((id) => ({ id, error: unreportedError() })),
    ],
  };
}
