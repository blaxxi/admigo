import { http, HttpResponse } from "msw";
import { useState } from "react";
import { useAction } from "../../src";
import type { ActionFinished } from "../../src";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { findPollOperation, jobOf } from "../../src/features/edit-record/model/jobs";
import { createTestAdmin, product } from "../factories";
import { emptyLists, renderShell } from "../shell";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const JOB_ID = "8a3f1c2e-1b7d-4a9e-9f0e-2c4d5e6f7a8b";
const JOB_URL = `${LUMEN_BASE_URL}/jobs/${JOB_ID}`;

function job(status: string, progress: number) {
  return { id: JOB_ID, status, progress, url: JOB_URL, message: status, result: null };
}

const STORED_JOBS = "admigo:jobs";

afterEach(() => {
  clearToasts();
  sessionStorage.removeItem(STORED_JOBS);
});

describe("job model", () => {
  it.each([[{ job: job("queued", 0) }], [{ data: job("running", 40) }], [job("queued", 0)]])(
    "should_read_a_job_from_an_accepted_answer",
    (answer) => {
      expect(jobOf(answer)).toMatchObject({ id: JOB_ID, url: JOB_URL });
    },
  );

  it.each([undefined, { data: product(1) }, { job: { id: JOB_ID } }])(
    "should_not_read_a_job_from_an_ordinary_answer",
    (answer) => {
      expect(jobOf(answer)).toBeUndefined();
    },
  );

  it("should_find_the_operation_that_polls_the_job_url", () => {
    const admin = createTestAdmin();

    expect(findPollOperation(admin, JOB_URL)?.id).toBe("jobs.show");
  });
});

describe("background job action", () => {
  it("should_follow_an_accepted_job_with_a_progress_toast_and_block_the_action", async () => {
    const steps = [job("running", 50), job("succeeded", 100)];
    let polls = 0;
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, () => {
          const next = steps[Math.min(polls, steps.length - 1)];
          polls += 1;
          return HttpResponse.json({ job: next });
        }),
      ],
    });
    const action = screen.getByRole("button", { name: "Reindex" });

    await action.click();

    await expect.element(action).toBeDisabled();
    await expect.element(screen.getByText("Reindex finished")).toBeVisible();
    await expect.element(action).toBeEnabled();
    expect(polls).toBe(2);
  });

  it("should_say_what_a_finished_job_reported", async () => {
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, () =>
          HttpResponse.json({ job: { ...job("succeeded", 100), message: "Indexed 12 products" } }),
        ),
      ],
    });

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByText("Reindex finished")).toBeVisible();
    await expect.element(screen.getByText("Indexed 12 products")).toBeVisible();
  });

  it("should_show_the_result_of_a_finished_job_with_a_copy_button", async () => {
    const link = "https://shop.example.test/index/12";
    const handlers = [
      lumen.list("products", [product(1)]),
      ...emptyLists(),
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
        HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
      ),
      http.get(`${LUMEN_BASE_URL}/jobs/:id`, () =>
        HttpResponse.json({ job: { ...job("succeeded", 100), result: { url: link } } }),
      ),
    ];
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin(handlers, {
        operations: { "products.reindex": { result: { path: "job.result.url" } } },
      }),
    });

    await screen.getByRole("button", { name: "Reindex" }).click();

    const result = page.getByRole("dialog");
    await expect.element(result.getByText(link)).toBeVisible();
    await expect.element(result.getByRole("button", { name: "Copy" })).toBeVisible();
  });

  it("should_report_a_failed_job_and_release_the_action", async () => {
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, () =>
          HttpResponse.json({ job: { ...job("failed", 30), message: "Index is locked" } }),
        ),
      ],
    });

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByText("Reindex failed")).toBeVisible();
    await expect.element(screen.getByText("Index is locked")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Reindex" })).toBeEnabled();
  });
});

describe("jobs across a reload", () => {
  it("should_keep_a_running_job_for_the_tab_while_it_runs", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, async () => {
          await gate;
          return HttpResponse.json({ job: job("succeeded", 100) });
        }),
      ],
    });

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.poll(() => sessionStorage.getItem(STORED_JOBS) ?? "").toContain(JOB_ID);
    release();
    await expect.element(screen.getByText("Reindex finished")).toBeVisible();
    await expect.poll(() => sessionStorage.getItem(STORED_JOBS) ?? "[]").toBe("[]");
  });

  it("should_resume_following_a_stored_job_after_a_reload", async () => {
    sessionStorage.setItem(
      STORED_JOBS,
      JSON.stringify([{ key: "products.reindex", action: "Reindex", job: job("running", 40) }]),
    );
    let polls = 0;
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, () => {
          polls += 1;
          return HttpResponse.json({ job: job("succeeded", 100) });
        }),
      ],
    });

    await expect.element(screen.getByText("Reindex finished")).toBeVisible();
    expect(polls).toBe(1);
    expect(sessionStorage.getItem(STORED_JOBS)).toBe("[]");
  });
});

function Finisher() {
  const [finished, setFinished] = useState<ActionFinished | undefined>(undefined);
  const reindex = useAction("products.reindex", { confirm: false, onFinished: setFinished });
  return (
    <>
      <button type="button" onClick={() => void reindex.run()}>
        Start
      </button>
      <output data-testid="finished">
        {finished === undefined
          ? ""
          : `${finished.ok ? "ok" : "failed"}:${finished.message ?? ""}:${JSON.stringify(
              jobOf(finished.answer)?.status ?? null,
            )}`}
      </output>
    </>
  );
}

function collectUnhandled(): { readonly reasons: unknown[]; stop(): void } {
  const reasons: unknown[] = [];
  const listen = (event: PromiseRejectionEvent) => {
    event.preventDefault();
    reasons.push(event.reason);
  };
  window.addEventListener("unhandledrejection", listen);
  return { reasons, stop: () => window.removeEventListener("unhandledrejection", listen) };
}

describe("jobs that end after the admin has gone", () => {
  it("should_not_reject_when_a_followed_job_ends_after_unmount", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let answered = false;
    const { screen } = await renderShell("/products", {
      handlers: [
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, async () => {
          await gate;
          answered = true;
          return HttpResponse.json({ job: job("succeeded", 100) });
        }),
      ],
    });
    await screen.getByRole("button", { name: "Reindex" }).click();
    await expect.poll(() => sessionStorage.getItem(STORED_JOBS) ?? "").toContain(JOB_ID);
    const unhandled = collectUnhandled();

    await screen.unmount();
    release();

    await expect.poll(() => answered).toBe(true);
    await expect.poll(() => sessionStorage.getItem(STORED_JOBS) ?? "[]").toBe("[]");
    await new Promise((resolve) => setTimeout(resolve, 0));
    unhandled.stop();
    expect(unhandled.reasons).toEqual([]);
  });
});

describe("finished jobs on custom pages", () => {
  it.each([
    ["succeeded", 'ok:Access ready:"succeeded"'],
    ["failed", "failed:Hub down:null"],
  ])("should_hand_a_%s_job_to_on_finished", async (status, expected) => {
    const { screen } = await renderShell("/", {
      handlers: [
        ...emptyLists(),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ job: job("queued", 0) }, { status: 202 }),
        ),
        http.get(`${LUMEN_BASE_URL}/jobs/:id`, () =>
          HttpResponse.json({
            job: {
              ...job(status, 100),
              message: status === "failed" ? "Hub down" : "Access ready",
            },
          }),
        ),
      ],
      home: Finisher,
    });

    await screen.getByRole("button", { name: "Start" }).click();

    await expect.element(screen.getByTestId("finished")).toHaveTextContent(expected);
  });

  it("should_hand_an_immediate_answer_to_on_finished", async () => {
    const { screen } = await renderShell("/", {
      handlers: [
        ...emptyLists(),
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () => HttpResponse.json({ ok: true })),
      ],
      home: Finisher,
    });

    await screen.getByRole("button", { name: "Start" }).click();

    await expect.element(screen.getByTestId("finished")).toHaveTextContent("ok::null");
  });
});
