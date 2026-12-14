import type { Admin } from "@admigo/core";
import { describe, expect, it } from "vitest";
import type { i18n as I18n } from "i18next";
import { useTranslation } from "react-i18next";
import { render } from "vitest-browser-react";
import { formatIssue } from "../../../src";
import { LocaleProvider, useFormat, useLabel } from "../../../src/shared/i18n";
import { createTestAdmin } from "../../factories";

const RESOURCE = "products";
const FIELD = "name";
const ENUM_FIELD = "status";
const ENUM_VALUE = "draft";
const TRANSLATED_RESOURCE = "Catalog";
const TRANSLATED_ENUM = "Not published";
const HUMANIZED_ENUM = "Draft";
const REQUIRED_ISSUE = { code: "required", field: "name", params: {} };
const TRANSLATED_REQUIRED = "Fill this in";

function Labels({ admin }: { readonly admin: Admin }) {
  const label = useLabel();
  const def = admin.resource(RESOURCE).def;
  const field = def.fields.find(({ name }) => name === FIELD);
  const status = def.fields.find(({ name }) => name === ENUM_FIELD);
  if (field === undefined || status === undefined) return null;
  return (
    <ul>
      <li>{label.resource(def)}</li>
      <li>{label.field(def, field)}</li>
      <li>{label.enumValue(def, status, ENUM_VALUE)}</li>
    </ul>
  );
}

describe("useLabel", () => {
  it("should_use_config_label_when_key_is_missing", async () => {
    const admin = createTestAdmin();
    const def = admin.resource(RESOURCE).def;

    const screen = await render(
      <LocaleProvider>
        <Labels admin={admin} />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText(def.label, { exact: true })).toBeVisible();
  });

  it("should_humanize_enum_value_when_no_label_exists", async () => {
    const admin = createTestAdmin();

    const screen = await render(
      <LocaleProvider>
        <Labels admin={admin} />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText(HUMANIZED_ENUM, { exact: true })).toBeVisible();
  });

  it("should_use_translation_when_key_exists", async () => {
    const admin = createTestAdmin();
    const app = {
      resources: {
        [RESOURCE]: {
          label: TRANSLATED_RESOURCE,
          enums: { [ENUM_FIELD]: { [ENUM_VALUE]: TRANSLATED_ENUM } },
        },
      },
    };

    const screen = await render(
      <LocaleProvider config={{ overrides: { en: { app } } }}>
        <Labels admin={admin} />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText(TRANSLATED_RESOURCE)).toBeVisible();
    await expect.element(screen.getByText(TRANSLATED_ENUM)).toBeVisible();
  });
});

function Instance({ seen }: { readonly seen: Set<I18n> }) {
  const { i18n } = useTranslation();
  seen.add(i18n);
  return <p>{TRANSLATED_RESOURCE}</p>;
}

describe("LocaleProvider", () => {
  it("should_keep_instance_when_inline_config_is_equal", async () => {
    const seen = new Set<I18n>();
    const config = () => ({ locales: ["en"], currency: "EUR" });
    const screen = await render(
      <LocaleProvider config={config()}>
        <Instance seen={seen} />
      </LocaleProvider>,
    );
    await expect.element(screen.getByText(TRANSLATED_RESOURCE)).toBeVisible();

    await screen.rerender(
      <LocaleProvider config={config()}>
        <Instance seen={seen} />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText(TRANSLATED_RESOURCE)).toBeVisible();
    expect(seen.size).toBe(1);
  });
});

describe("formatIssue", () => {
  it("should_use_app_messages_when_locale_provider_is_mounted", async () => {
    const config = {
      overrides: { en: { admigo: { validation: { required: TRANSLATED_REQUIRED } } } },
    };

    const screen = await render(
      <LocaleProvider config={config}>
        <p>{TRANSLATED_RESOURCE}</p>
      </LocaleProvider>,
    );

    await expect.element(screen.getByText(TRANSLATED_RESOURCE)).toBeVisible();
    await expect.poll(() => formatIssue(REQUIRED_ISSUE)).toBe(TRANSLATED_REQUIRED);
  });

  it("should_return_issue_code_when_locale_provider_unmounted", async () => {
    const screen = await render(
      <LocaleProvider>
        <p>{TRANSLATED_RESOURCE}</p>
      </LocaleProvider>,
    );
    await expect.element(screen.getByText(TRANSLATED_RESOURCE)).toBeVisible();

    await screen.unmount();

    expect(formatIssue(REQUIRED_ISSUE)).toBe(REQUIRED_ISSUE.code);
  });
});

function Formatted() {
  const format = useFormat();
  return (
    <p>
      {format.date("2026-03-05")} · {format.money(1234.56).replace(/[\u202f\u00a0]/gu, " ")}
    </p>
  );
}

describe("fixed formats", () => {
  it("should_format_dates_and_money_in_the_fixed_format_when_one_is_set", async () => {
    const screen = await render(
      <LocaleProvider
        config={{ currency: "EUR" }}
        format={{ locale: "fr-FR", date: "dd.MM.yyyy", hour12: false }}
      >
        <Formatted />
      </LocaleProvider>,
    );

    await expect.element(screen.getByText("05.03.2026 · 1 234,56 €")).toBeVisible();
  });
});
