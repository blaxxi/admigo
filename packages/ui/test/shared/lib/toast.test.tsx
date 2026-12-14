import { AdminError } from "@admigo/core";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { Providers } from "../../../src/app/providers/providers";
import { notify, useNotify } from "../../../src/shared/lib";
import type { Notify } from "../../../src/shared/lib";
import { toast } from "../../../src/shared/ui/ding/ding-toaster";
import en from "../../../src/shared/i18n/locales/en/admigo";
import { createTestAdmin } from "../../factories";
import { clearToasts, expectToast } from "../../toast";

const SAVED = ($: typeof en) => $.notifications.update.success;
const MESSAGES = {
  loading: ($: typeof en) => $.notifications.update.pending,
  success: SAVED,
  error: ($: typeof en) => $.notifications.update.error,
  unconfirmed: ($: typeof en) => $.notifications.update.unconfirmed,
};
const TOTAL = 4;
const REASON = "Vehicle or driver is unavailable";

async function renderToaster() {
  return render(
    <Providers admin={createTestAdmin()}>
      <main />
    </Providers>,
  );
}

function SavedOnMount() {
  useEffect(() => {
    notify.success(SAVED);
  }, []);
  return <main />;
}

afterEach(clearToasts);

describe("notify", () => {
  it("should_show_success_then_error_when_promise_toast_settles", async () => {
    const screen = await renderToaster();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();

    await notify.promise(() => Promise.resolve(), MESSAGES);
    await expectToast(en.notifications.update.success);
    await notify.promise(() => Promise.reject(new Error("boom")), MESSAGES).catch(() => undefined);

    await expectToast(en.notifications.update.error);
  });

  it("should_say_why_the_server_refused_a_change", async () => {
    const screen = await renderToaster();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();
    const refused = new AdminError("conflict", REASON, {
      delivery: "answered",
      formError: REASON,
    });

    await notify.promise(() => Promise.reject(refused), MESSAGES).catch(() => undefined);

    await expectToast(en.notifications.update.error);
    await expect.element(screen.getByText(REASON)).toBeVisible();
  });

  it("should_keep_a_bare_status_line_out_of_the_failure_toast", async () => {
    const screen = await renderToaster();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();
    const failed = new AdminError("conflict", "HTTP 409", { delivery: "answered" });

    await notify.promise(() => Promise.reject(failed), MESSAGES).catch(() => undefined);

    await expectToast(en.notifications.update.error);
    expect(screen.getByText("HTTP 409").query()).toBeNull();
  });

  it("should_count_done_items_when_progress_advances", async () => {
    const screen = await renderToaster();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();

    const progress = notify.progress(($) => $.notifications.update.pending, TOTAL);
    progress.advance(1);

    await expect.element(screen.getByText("1 of 4")).toBeVisible();
    progress.finish(SAVED);
    await expectToast(en.notifications.update.success);
  });

  it("should_show_toast_when_child_notifies_in_mount_effect", async () => {
    await render(
      <Providers admin={createTestAdmin()}>
        <SavedOnMount />
      </Providers>,
    );

    await expectToast(en.notifications.update.success);
  });

  it("should_not_run_request_when_no_locale_provider_is_mounted", () => {
    const run = vi.fn(() => Promise.resolve());

    const call = () => notify.promise(run, MESSAGES);

    expect(call).toThrow(/mounted LocaleProvider/);
    expect(run).not.toHaveBeenCalled();
  });

  it("should_word_a_late_toast_with_the_locale_it_was_bound_under", async () => {
    let bound: Notify | undefined;
    function Bind() {
      bound = useNotify();
      return <main />;
    }
    const screen = await render(
      <Providers admin={createTestAdmin()}>
        <Bind />
      </Providers>,
    );
    await expect.element(screen.getByRole("main")).toBeInTheDocument();
    await screen.unmount();

    bound?.success(SAVED);

    expect(toast.getState().toasts.map((item) => item.title)).toContain(
      en.notifications.update.success,
    );
  });

  it("should_show_full_progress_when_total_is_zero", async () => {
    const screen = await renderToaster();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();

    const progress = notify.progress(($) => $.notifications.update.pending, 0);
    progress.advance(0);

    await expect.element(screen.getByText("0 of 0")).toBeVisible();
    expect(toast.getState().toasts.map((item) => item.progress)).toEqual([1]);
  });
});
