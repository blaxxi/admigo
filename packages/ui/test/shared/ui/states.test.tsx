import { AdminError } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { EmptyState, ErrorState } from "../../../src/shared/ui/states";
import { Skeleton } from "../../../src/shared/ui/shadcn/skeleton";
import en from "../../../src/shared/i18n/locales/en/admigo";
import { axeViolations } from "../../axe";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import { render } from "vitest-browser-react";
import { Providers } from "../../../src/app/providers/providers";
import "../../../src/app/styles/styles.css";

const MATCHES = "No matching lamps";
const NOTHING = "No lamps yet";
const TRY = "Try another status.";
const SKELETON = "skeleton";
const RECORD_PATH = "/products/7";
const TITLES = {
  validation: en.states.validation.title,
  unauthorized: en.states.unauthorized.title,
  forbidden: en.states.forbidden.title,
  notFound: en.states.notFound.title,
  conflict: en.states.conflict.title,
  unsupported: en.states.generic.title,
  server: en.states.server.title,
  network: en.states.network.title,
} as const;
type Kind = keyof typeof TITLES;
const KINDS = Object.keys(TITLES).filter((kind): kind is Kind => kind in TITLES);
const RETRYABLE: ReadonlySet<string> = new Set(["network", "server"]);
const NO_ANIMATION = "none";

function adminError(kind: Kind): AdminError {
  return new AdminError(kind, `Failed with ${kind}`);
}

const DARK_CLASS = "dark";
const SCHEMES = ["light", "dark"] as const;
const SCENES = {
  errors: () => (
    <main>
      {KINDS.map((kind) => (
        <ErrorState key={kind} error={adminError(kind)} onRetry={() => undefined} />
      ))}
    </main>
  ),
  empty: () => (
    <main>
      <EmptyState
        title={MATCHES}
        description={TRY}
        icon={<svg />}
        action={<button type="button">{en.states.filtered.action}</button>}
      />
      <EmptyState title={NOTHING} description={TRY} tone="success" icon={<svg />} />
    </main>
  ),
} as const;

afterEach(async () => {
  document.documentElement.classList.remove(DARK_CLASS);
  await commands.emulateReducedMotion("no-preference");
});

describe("states accessibility", () => {
  it.each(
    SCHEMES.flatMap((scheme) =>
      Object.entries(SCENES).map(([scene, Scene]) => ({ scheme, scene, Scene })),
    ),
  )(
    "should_render_without_axe_violations_when_showing_states ($scene, $scheme)",
    async ({ scheme, Scene }) => {
      document.documentElement.classList.toggle(DARK_CLASS, scheme === "dark");

      const screen = await renderWithProviders(<Scene />);

      await expect.element(screen.getByRole("main")).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);
    },
  );
});

describe("Skeleton", () => {
  it("should_not_pulse_when_user_prefers_reduced_motion", async () => {
    await commands.emulateReducedMotion("reduce");

    const screen = await renderWithProviders(<Skeleton data-testid={SKELETON} />);

    const skeleton = screen.getByTestId(SKELETON).element();
    expect(getComputedStyle(skeleton).animationName).toBe(NO_ANIMATION);
  });
});

describe("ErrorState", () => {
  it.each(KINDS)("should_render_retry_only_for_network_and_server_errors (%s)", async (kind) => {
    const screen = await renderWithProviders(
      <ErrorState error={adminError(kind)} onRetry={vi.fn()} />,
    );

    await expect.element(screen.getByText(TITLES[kind])).toBeVisible();

    const retry = screen.getByRole("button", { name: en.states.network.action });
    expect(retry.query() !== null).toBe(RETRYABLE.has(kind));
  });

  it("should_call_retry_when_network_error_is_retried", async () => {
    const onRetry = vi.fn();
    const screen = await renderWithProviders(
      <ErrorState error={adminError("network")} onRetry={onRetry} />,
    );

    await screen.getByRole("button", { name: en.states.network.action }).click();

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("should_call_on_unauthorized_when_user_signs_in_again", async () => {
    const onUnauthorized = vi.fn();
    const screen = await renderWithProviders(<ErrorState error={adminError("unauthorized")} />, {
      onUnauthorized,
    });

    await screen.getByRole("button", { name: en.states.unauthorized.action }).click();

    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("should_offer_reload_when_record_changed_elsewhere", async () => {
    const onRetry = vi.fn();
    const screen = await renderWithProviders(
      <ErrorState error={adminError("conflict")} onRetry={onRetry} />,
    );

    await screen.getByRole("button", { name: en.states.conflict.action }).click();

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("should_hide_sign_in_when_app_has_no_session_handler", async () => {
    const screen = await render(
      <Providers admin={createTestAdmin()}>
        <ErrorState error={adminError("unauthorized")} />
      </Providers>,
    );

    await expect.element(screen.getByText(en.states.unauthorized.title)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: en.states.unauthorized.action }))
      .not.toBeInTheDocument();
  });

  it("should_render_title_as_heading_of_given_level", async () => {
    const screen = await renderWithProviders(<ErrorState error={adminError("server")} level={1} />);

    await expect
      .element(screen.getByRole("heading", { level: 1, name: en.states.server.title }))
      .toBeVisible();
  });

  it("should_link_back_to_list_when_record_is_not_found", async () => {
    const screen = await renderWithProviders(<ErrorState error={adminError("notFound")} />, {
      path: RECORD_PATH,
    });

    const back = screen.getByRole("link", { name: en.states.notFound.action });

    await expect.element(back).toHaveAttribute("href", "/products");
  });

  it("should_render_inline_alert_when_error_is_validation", async () => {
    const screen = await renderWithProviders(<ErrorState error={adminError("validation")} />);

    await expect
      .element(screen.getByRole("alert").getByText(en.states.validation.title))
      .toBeVisible();
  });

  it("should_render_generic_copy_when_error_is_not_admin_error", async () => {
    const screen = await renderWithProviders(<ErrorState error={new TypeError("boom")} />);

    await expect.element(screen.getByText(en.states.generic.title)).toBeVisible();
  });
});

describe("EmptyState", () => {
  it("should_run_its_action_when_the_action_is_pressed", async () => {
    const onClear = vi.fn();
    const screen = await renderWithProviders(
      <EmptyState
        title={MATCHES}
        action={
          <button type="button" onClick={onClear}>
            {en.states.filtered.action}
          </button>
        }
      />,
    );

    await screen.getByRole("button", { name: en.states.filtered.action }).click();

    expect(onClear).toHaveBeenCalledOnce();
  });
});
