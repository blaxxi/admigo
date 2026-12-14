import { AdminError } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";
import {
  SignInHeading,
  SignInMethods,
  SignInPanel,
  SignInProviderMark,
  SignInScreen,
  useSignIn,
} from "../../src";
import type { SignInScreenProps } from "../../src";
import en from "../../src/shared/i18n/locales/en/admigo";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { customAuth, fakeSanctum, LUMEN_LOGIN, sanctumAuth } from "../msw/auth";
import { lumen } from "../msw/lumen";
import { controlHeight, heightOf } from "../control-scale";
import { emptyLists, renderShell, SIGN_IN_TITLE } from "../shell";
import type { AuthMechanism, SignInMethod, SignInOption } from "../../src/shared/auth";
import "../../src/app/styles/styles.css";

const FORGOT = "https://lumen.test/forgot-password";
const TAGLINE = "Orders, products and customers in one place.";
const PHONE = { width: 390, height: 844 } as const;
const LAYOUTS: readonly SignInScreenProps[] = [
  { layout: "centered" },
  { layout: "split", tagline: TAGLINE, image: { src: "/light.png", dark: "/dark.png" } },
  { layout: "backdrop", image: { src: "/map.svg" } },
  { layout: "picker" },
];
const PASSWORD: Extract<SignInOption, { kind: "password" }> = {
  kind: "password",
  identifier: "email",
  remember: false,
};
const GOOGLE: SignInOption = { kind: "redirect", provider: "Google" };

function screenOf(props: SignInScreenProps) {
  return function Composed() {
    return <SignInScreen {...props} />;
  };
}

function choice(...options: SignInOption[]): SignInMethod {
  return { kind: "choice", options };
}

async function openLumen(props: SignInScreenProps, viewport?: typeof PHONE) {
  const backend = fakeSanctum();
  const auth = sanctumAuth(backend);
  const admin = createTestAdmin(
    [...backend.handlers, lumen.list("products", [product(1)]), ...emptyLists()],
    {},
    { headers: auth.headers, query: auth.query, recover: auth.refresh },
  );
  const shell = await renderShell("/products", {
    admin,
    auth,
    signIn: screenOf(props),
    ...(viewport === undefined ? {} : { viewport }),
  });
  await expect.element(shell.screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
  return { ...shell, backend };
}

function rendered(auth: AuthMechanism, props: SignInScreenProps) {
  return renderShell("/products", { auth, signIn: screenOf(props) });
}

describe("bare sign-in", () => {
  it("should_show_only_the_form_and_name_nothing_but_sign_in", async () => {
    const backend = fakeSanctum();
    const auth = sanctumAuth(backend);
    const { screen } = await renderShell("/products", {
      auth,
      signIn: screenOf({ layout: "bare" }),
      title: { template: "{page} · Admin — Lumen" },
    });
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toBeVisible();

    expect(screen.getByRole("heading").query()).toBeNull();
    expect(document.querySelector('[data-slot="sign-in-header"]')).toBeNull();
    expect(document.body.textContent).not.toContain("Lumen");
    await expect.poll(() => document.title).toBe(en.auth.signIn.documentTitle);
  });
});

describe("sign-in layouts", () => {
  afterEach(async () => {
    await commands.emulateColorScheme("light");
  });

  it.each(LAYOUTS.map((props) => [props.layout, props] as const))(
    "should_sign_in_from_the_%s_layout",
    async (_, props) => {
      const { screen, router, backend } = await openLumen(props);

      await screen.getByLabelText(en.auth.signIn.email).fill(LUMEN_LOGIN.email);
      if (props.layout === "picker") {
        await screen.getByRole("button", { name: en.auth.signIn.next }).click();
      }
      await screen
        .getByLabelText(en.auth.signIn.password, { exact: true })
        .fill(LUMEN_LOGIN.password);
      await screen.getByRole("button", { name: en.auth.signIn.submit }).click();

      await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
      expect(router.state.location.pathname).toBe("/products");
      expect(backend.signedIn()).toBe(true);
    },
  );

  it.each(
    LAYOUTS.flatMap((props) =>
      (["light", "dark"] as const).map((scheme) => [props.layout, scheme, props] as const),
    ),
  )("should_pass_axe_on_the_%s_layout_in_%s_mode", async (_, scheme, props) => {
    await commands.emulateColorScheme(scheme);
    await openLumen(props);

    expect(await axeViolations()).toEqual([]);
  });

  it("should_show_the_brand_panel_with_its_line_and_both_pictures_on_wide_screens_only", async () => {
    const { screen } = await openLumen(LAYOUTS[1] ?? {});
    const panel = document.querySelector('[data-slot="sign-in-brand"]');

    await expect.element(screen.getByText(TAGLINE)).toBeVisible();
    const sources = [...(panel?.querySelectorAll("img") ?? [])].map((image) =>
      image.getAttribute("src"),
    );
    expect(sources).toEqual(["/light.png", "/dark.png"]);
  });

  it("should_hide_the_brand_panel_on_a_phone", async () => {
    const { screen } = await openLumen(LAYOUTS[1] ?? {}, PHONE);

    await expect.element(screen.getByText(TAGLINE)).not.toBeVisible();
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toBeVisible();
  });

  it("should_link_to_password_recovery_when_the_backend_has_it", async () => {
    const auth = customAuth({ method: { ...PASSWORD, forgot: FORGOT } });
    const { screen } = await rendered(auth, { layout: "centered" });

    await expect
      .element(screen.getByRole("link", { name: en.auth.signIn.forgot }))
      .toHaveAttribute("href", FORGOT);
  });

  it("should_offer_providers_below_the_password_form_with_their_marks", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => new Promise(() => undefined));
    const auth = customAuth({ method: choice(PASSWORD, GOOGLE), login });
    const { screen } = await rendered(auth, { layout: "centered" });

    await expect.element(screen.getByText(en.auth.signIn.lead.choice)).toBeVisible();
    await expect.element(screen.getByText(en.auth.signIn.or)).toBeVisible();
    const google = screen.getByRole("button", { name: "Continue with Google" });
    await expect
      .poll(() => google.element().querySelector('[data-slot="provider-mark"] svg'))
      .not.toBeNull();
    await google.click();

    expect(login).toHaveBeenCalledWith(expect.objectContaining({ provider: "Google" }));
  });

  it("should_ask_for_the_email_before_the_password_in_the_picker", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.reject(new Error("stop")));
    const auth = customAuth({ method: PASSWORD, login });
    const { screen } = await rendered(auth, { layout: "picker" });

    await expect.element(screen.getByText(en.auth.signIn.lead.identifierEmail)).toBeVisible();
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toHaveFocus();
    await userEvent.keyboard(`${LUMEN_LOGIN.email}{Enter}`);

    await expect.element(screen.getByText(en.auth.signIn.lead.secret)).toBeVisible();
    await expect.element(screen.getByText(LUMEN_LOGIN.email)).toBeVisible();
    const hidden = document.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    expect(hidden?.value).toBe(LUMEN_LOGIN.email);
    await expect
      .element(screen.getByLabelText(en.auth.signIn.password, { exact: true }))
      .toHaveFocus();
    await userEvent.keyboard(`${LUMEN_LOGIN.password}{Enter}`);
    expect(login).toHaveBeenCalledWith({
      kind: "password",
      identifier: LUMEN_LOGIN.email,
      password: LUMEN_LOGIN.password,
    });

    await screen.getByRole("button", { name: en.auth.signIn.changeEmail }).click();
    await expect
      .element(screen.getByLabelText(en.auth.signIn.email))
      .toHaveValue(LUMEN_LOGIN.email);
  });

  it("should_size_the_change_button_to_the_control_height", async () => {
    const auth = customAuth({ method: PASSWORD });
    const { screen } = await rendered(auth, { layout: "picker" });

    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toHaveFocus();
    await userEvent.keyboard(`${LUMEN_LOGIN.email}{Enter}`);

    const change = screen.getByRole("button", { name: en.auth.signIn.changeEmail });
    await expect.element(change).toBeVisible();
    expect(heightOf(change.element())).toBe(controlHeight());
  });

  it("should_list_every_method_first_in_the_picker_and_go_back_to_the_list", async () => {
    const auth = customAuth({ method: choice(GOOGLE, PASSWORD, { kind: "apiKey" }) });
    const { screen } = await rendered(auth, { layout: "picker" });

    await expect.element(screen.getByText(en.auth.signIn.lead.choice)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Continue with Google" }))
      .toHaveFocus();
    await screen.getByRole("button", { name: en.auth.signIn.option.apiKey }).click();
    await expect.element(screen.getByLabelText(en.auth.signIn.apiKey)).toBeVisible();
    await screen.getByRole("button", { name: en.auth.signIn.back }).click();

    await expect
      .element(screen.getByRole("button", { name: en.auth.signIn.option.email }))
      .toBeVisible();
  });

  it("should_describe_a_single_provider_by_name", async () => {
    const auth = customAuth({ method: { kind: "redirect", provider: "Keycloak" } });
    const { screen } = await rendered(auth, { layout: "backdrop" });

    await expect
      .element(screen.getByText(en.auth.signIn.lead.provider.replace("{provider}", "Keycloak")))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Continue with Keycloak" }))
      .toBeVisible();
  });

  it("should_place_the_panel_inside_a_layout_the_app_composes", async () => {
    const auth = customAuth({ method: PASSWORD });
    const { screen } = await renderShell("/products", {
      auth,
      signIn: function Custom() {
        return (
          <main>
            <SignInPanel align="start" />
          </main>
        );
      },
    });

    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toBeVisible();
  });

  it("should_use_the_apps_own_heading_copy", async () => {
    const auth = customAuth({ method: PASSWORD });
    const { screen } = await rendered(auth, {
      title: "Welcome back to the back office",
      description: "Staff accounts only.",
    });

    await expect
      .element(screen.getByRole("heading", { name: "Welcome back to the back office" }))
      .toBeVisible();
    await expect.element(screen.getByText("Staff accounts only.")).toBeVisible();
  });

  it("should_send_the_apps_extra_fields_with_the_password", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.reject(new Error("stop")));
    const auth = customAuth({ method: PASSWORD, login });
    const { screen } = await rendered(auth, {
      fields: <input name="workspace" aria-label="Workspace" defaultValue="north" />,
    });

    await screen.getByLabelText(en.auth.signIn.email).fill(LUMEN_LOGIN.email);
    await screen.getByLabelText(en.auth.signIn.password, { exact: true }).fill("secret");
    await screen.getByRole("button", { name: en.auth.signIn.submit }).click();

    expect(login).toHaveBeenCalledWith({
      kind: "password",
      identifier: LUMEN_LOGIN.email,
      password: "secret",
      extra: { workspace: "north" },
    });
  });

  it("should_draw_providers_with_the_apps_own_button", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => new Promise(() => undefined));
    const auth = customAuth({ method: choice(PASSWORD, GOOGLE), login });
    const { screen } = await rendered(auth, {
      renderProvider: (button) => (
        <button type="button" data-custom onClick={button.onClick} disabled={button.disabled}>
          {button.mark}
          {`${button.label} (SSO)`}
        </button>
      ),
    });

    await screen.getByRole("button", { name: "Continue with Google (SSO)" }).click();

    expect(login).toHaveBeenCalledWith(expect.objectContaining({ provider: "Google" }));
  });

  it("should_replace_the_header_footer_and_brand_panel_from_slots", async () => {
    const auth = customAuth({ method: PASSWORD });
    const { screen } = await rendered(auth, {
      layout: "split",
      header: <span>Acme operations</span>,
      footer: <a href="/terms">Terms of use</a>,
      panel: <p>Built for the night shift.</p>,
      className: "acme-sign-in",
    });

    await expect.element(screen.getByText("Acme operations")).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Terms of use" })).toBeVisible();
    await expect.element(screen.getByText("Built for the night shift.")).toBeVisible();
    const root = document.querySelector('[data-slot="sign-in-screen"]');
    expect(root?.classList.contains("acme-sign-in")).toBe(true);
    expect(root?.querySelector('[data-slot="sign-in-heading"]')).not.toBeNull();
  });

  it("should_draw_the_apps_background_behind_the_card", async () => {
    const auth = customAuth({ method: PASSWORD });
    const { screen } = await rendered(auth, {
      layout: "backdrop",
      background: <div data-testid="globe" />,
    });

    await expect.element(screen.getByTestId("globe")).toBeInTheDocument();
  });

  it("should_compose_the_parts_into_the_apps_own_page", async () => {
    const auth = customAuth({ method: choice(PASSWORD, GOOGLE) });
    const { screen } = await renderShell("/products", {
      auth,
      signIn: function Custom() {
        return (
          <main>
            <SignInHeading title="Operations console" className="acme" />
            <SignInMethods />
          </main>
        );
      },
    });

    await expect.element(screen.getByRole("heading", { name: "Operations console" })).toBeVisible();
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Continue with Google" }))
      .toBeVisible();
  });

  it("should_build_fully_custom_markup_on_the_headless_hook", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() =>
      Promise.reject(new AdminError("unauthorized", "no", { status: 401 })),
    );
    const auth = customAuth({ method: choice(PASSWORD, GOOGLE), login });
    function Custom() {
      const signIn = useSignIn();
      return (
        <main>
          {signIn.providers.map((option) => (
            <button
              key={option.provider}
              type="button"
              onClick={() => void signIn.redirect(option)}
            >
              <SignInProviderMark provider={option.provider} />
              {option.provider}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              void signIn.password({ identifier: "ada@example.test", password: "wrong" })
            }
          >
            Quick sign-in
          </button>
          {signIn.message === undefined ? null : <p data-testid="failure">{signIn.message}</p>}
        </main>
      );
    }
    const { screen } = await renderShell("/products", { auth, signIn: Custom });

    await screen.getByRole("button", { name: "Quick sign-in" }).click();

    await expect.element(screen.getByTestId("failure")).toHaveTextContent(en.auth.failure.invalid);
    await screen.getByRole("button", { name: "Google" }).click();
    expect(login).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "redirect", provider: "Google" }),
    );
  });
});
