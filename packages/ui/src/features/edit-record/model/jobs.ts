import { isRecord } from "@admigo/core/primitives";
import type { Admin, Id, OperationDef } from "@admigo/core";
import { escapeRegExp } from "es-toolkit/string";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { pathInput } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { PERCENT, readStored, useNotify, writeStored } from "@/shared/lib";
import type { Notify } from "@/shared/lib";

export interface JobState {
  readonly id: Id;
  readonly status: string;
  readonly progress: number | undefined;
  readonly url: string | undefined;
  readonly message: string | undefined;
}

const DONE = /^(succeeded|success|completed|complete|done|finished)$/i;
const FAILED = /^(failed|failure|error|errored|cancelled|canceled|aborted)$/i;
const ENVELOPES = ["job", "data", "operation"];
const FIRST_POLL_MS = 400;
const MAX_POLL_MS = 3000;
const BACKOFF = 1.5;

function asJob(value: unknown): JobState | undefined {
  if (!isRecord(value)) return undefined;
  const { id, status, progress, url, message } = value;
  if ((typeof id !== "string" && typeof id !== "number") || typeof status !== "string") {
    return undefined;
  }
  if (typeof progress !== "number" && typeof url !== "string") return undefined;
  return {
    id,
    status,
    progress: typeof progress === "number" ? progress : undefined,
    url: typeof url === "string" ? url : undefined,
    message: typeof message === "string" && message !== "" ? message : undefined,
  };
}

export function jobOf(answer: unknown): JobState | undefined {
  if (!isRecord(answer)) return undefined;
  for (const key of ENVELOPES) {
    const found = asJob(answer[key]);
    if (found !== undefined) return found;
  }
  return asJob(answer);
}

function templatePattern(path: string): RegExp {
  const parts = path.split(/\{[^}]+\}/).map(escapeRegExp);
  return new RegExp(`${parts.join("[^/]+")}$`);
}

export function findPollOperation(admin: Admin, url: string | undefined): OperationDef | undefined {
  if (url === undefined || !URL.canParse(url)) return undefined;
  const path = new URL(url).pathname;
  return admin.config.operations.find(
    (operation) =>
      operation.method === "get" &&
      operation.params.some((param) => param.in === "path") &&
      templatePattern(operation.path).test(path),
  );
}

interface StoredJob {
  readonly key: string;
  readonly action: string;
  readonly job: JobState;
}

const STORE = "admigo:jobs";

function storedOf(value: unknown): StoredJob | undefined {
  if (!isRecord(value)) return undefined;
  const { key, action } = value;
  const job = asJob(value["job"]);
  return typeof key === "string" && typeof action === "string" && job !== undefined
    ? { key, action, job }
    : undefined;
}

function storedJobs(): readonly StoredJob[] {
  try {
    const raw: unknown = JSON.parse(readStored(STORE, "session") ?? "[]");
    return Array.isArray(raw) ? raw.flatMap((entry) => storedOf(entry) ?? []) : [];
  } catch {
    return [];
  }
}

function storeJobs(jobs: readonly StoredJob[]): void {
  writeStored(STORE, JSON.stringify(jobs), "session");
}

function keep(entry: StoredJob): void {
  storeJobs([...storedJobs().filter((stored) => stored.key !== entry.key), entry]);
}

function drop(key: string): void {
  storeJobs(storedJobs().filter((stored) => stored.key !== key));
}

const running = new Set<string>();
const listeners = new Set<() => void>();

function setRunning(key: string, on: boolean): void {
  if (on) running.add(key);
  else running.delete(key);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useJobRunning(key: string): boolean {
  return useSyncExternalStore(subscribe, () => running.has(key));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface JobEnd {
  readonly ok: boolean;
  readonly answer: unknown;
  readonly message: string | undefined;
}

export async function followJob(
  admin: Admin,
  key: string,
  first: JobState,
  action: string,
  notify: Notify,
): Promise<JobEnd | undefined> {
  const poll = findPollOperation(admin, first.url);
  const values = { action };
  if (poll === undefined) {
    notify.success(($) => $.jobs.started, values);
    return undefined;
  }
  const progress = notify.progress(($) => $.jobs.running, PERCENT, values);
  if (first.progress !== undefined) progress.advance(first.progress);
  setRunning(key, true);
  keep({ key, action, job: first });
  let job = first;
  let answer: unknown = undefined;
  let delay = FIRST_POLL_MS;
  try {
    while (!DONE.test(job.status) && !FAILED.test(job.status)) {
      await wait(delay);
      delay = Math.min(delay * BACKOFF, MAX_POLL_MS);
      answer = await admin.invoke(poll.id, { path: pathInput(poll, [job.id]) });
      const next = jobOf(answer);
      if (next === undefined) break;
      job = next;
      keep({ key, action, job });
      if (job.progress !== undefined) progress.advance(job.progress);
    }
    if (DONE.test(job.status)) {
      progress.finish(($) => $.jobs.done, job.message);
      return { ok: true, answer, message: job.message };
    }
    progress.fail(($) => $.jobs.failed, job.message);
    return { ok: false, answer: undefined, message: job.message };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    progress.fail(($) => $.jobs.failed, message);
    return { ok: false, answer: undefined, message };
  } finally {
    setRunning(key, false);
    drop(key);
  }
  return undefined;
}

export function useResumeJobs(): void {
  const admin = useAdmin();
  const client = useQueryClient();
  const notify = useNotify();
  useEffect(() => {
    for (const { key, action, job } of storedJobs())
      if (!running.has(key))
        void followJob(admin, key, job, action, notify).then(() => client.invalidateQueries());
  }, [admin, client, notify]);
}
