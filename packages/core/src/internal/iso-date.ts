import { z } from "zod";
import { AdminError } from "../errors.js";

const YEAR = /^\d{4}-/;
const isoDate = z.iso.date();
const isoDateTime = z.iso.datetime({ offset: true });

export function isIsoDateString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    YEAR.test(value) &&
    (isoDate.safeParse(value).success || isoDateTime.safeParse(value).success)
  );
}

export function toIsoString(date: Date, subject: string): string {
  if (Number.isNaN(date.getTime())) {
    throw new AdminError("server", `${subject} must be a valid date`);
  }
  return date.toISOString();
}
