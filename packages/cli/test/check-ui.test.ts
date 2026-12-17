import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { checkUi } from "../src/checks/ui.js";
import { loadApp, writeInstallation } from "../src/config/load.js";
import { api, createApp, quiet } from "./config-fixture.js";

const VIEW = { routes: ["/"], viewports: "1280x800", schemes: "light" } as const;
const NAVIGATION_MS = 30_000;
const IDLE_MS = 5000;
const READY_MS = 15_000;
const SIGN_IN_WAITS_MS = 2 * 15_000;
const CHECK_BUDGET_MS = NAVIGATION_MS + IDLE_MS + READY_MS + 10_000;

vi.setConfig({ testTimeout: CHECK_BUDGET_MS });

function page(body: string): string {
  return `<!doctype html><html lang="en" data-app-ready="true"><head><meta charset="utf-8"><title>Orders</title></head><body style="margin:0;font:14px sans-serif"><main style="padding:16px">${body}</main></body></html>`;
}

async function admin(body: string): Promise<string> {
  return api((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(page(body));
  });
}

it("should_report_each_violation_with_its_fix_when_the_admin_breaks_the_scale", async () => {
  const url = await admin('<button style="height:44px">Save</button>');

  const result = await checkUi({ url, ...VIEW }, quiet);

  expect(result.violations).toBeGreaterThan(0);
  const text = result.lines.join("\n");
  expect(text).toContain("scale.control");
  expect(text).toContain("Fix: Keep controls 28–32px high");
});

it("should_report_no_violations_when_the_admin_keeps_the_scale", async () => {
  const url = await admin('<button style="height:30px;cursor:pointer">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"] }, quiet);

  expect(result.violations).toBe(0);
  expect(result.lines).toContain("No violations.");
});

it("should_use_the_configured_admin_url_when_no_url_is_given", async () => {
  const url = await admin('<button style="height:30px">Save</button>');
  const { directory } = await createApp();
  const app = await loadApp(directory);
  await writeInstallation(directory, {
    ...app.installation,
    defaults: { ...app.installation.defaults, url },
  });

  const result = await checkUi({ cwd: directory, ...VIEW, only: ["scale.control"] }, quiet);

  expect(result.lines[0]).toContain(url);
});

it("should_explain_how_to_install_playwright_when_it_is_missing", async () => {
  const missing = () => Promise.reject(new Error("Cannot find package 'playwright'"));

  await expect(
    checkUi({ url: "http://127.0.0.1:9", ...VIEW }, { ...quiet, playwright: missing }),
  ).rejects.toThrow(/playwright install chromium/);
});

it("should_refuse_an_address_that_is_not_http", async () => {
  await expect(checkUi({ url: "file:///etc/passwd", ...VIEW }, quiet)).rejects.toThrow(/http/);
});

it("should_pass_a_two_line_account_card_without_any_built_in_exception", async () => {
  const url = await admin(
    '<button data-slot="user-card" style="height:44px;display:flex;align-items:center;line-height:16px;cursor:pointer"><span style="display:flex;flex-direction:column"><span>Ada Lovelace</span><span>ada@example.com</span></span></button>',
  );

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"] }, quiet);

  expect(result.violations).toBe(0);
});

it("should_skip_a_finding_the_project_allowlist_names", async () => {
  const url = await admin('<button data-slot="legacy" style="height:44px">Save</button>');
  const { directory } = await createApp();
  const allowlist = join(directory, "exceptions.json");
  await writeFile(
    allowlist,
    JSON.stringify([
      {
        rule: "scale.control",
        selector: "legacy",
        reason: "A third-party widget sets its height.",
      },
    ]),
  );

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"], allowlist }, quiet);

  expect(result.violations).toBe(0);
});

it("should_pass_with_warnings_when_only_layout_rules_fail", async () => {
  const url = await admin('<button style="height:44px">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"] }, quiet);

  expect(result.violations).toBeGreaterThan(0);
  expect(result.failed).toBe(false);
  expect(result.lines.join("\n")).toMatch(/0 errors, \d+ warnings/);
});

it("should_fail_on_warnings_when_strict", async () => {
  const url = await admin('<button style="height:44px">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"], strict: true }, quiet);

  expect(result.failed).toBe(true);
});

it("should_fail_when_a_page_shows_developer_text", async () => {
  const url = await admin("<p>Owner: [object Object]</p>");

  const result = await checkUi({ url, ...VIEW, only: ["content.dev-text"] }, quiet);

  expect(result.failed).toBe(true);
  expect(result.lines.join("\n")).toMatch(/[1-9]\d* errors?/);
});

it("should_count_the_same_errors_in_the_report_when_a_page_shows_developer_text", async () => {
  const url = await admin("<p>Owner: [object Object]</p>");
  const out = await mkdtemp(join(tmpdir(), "admigo-check-ui-report-"));

  try {
    const result = await checkUi({ url, ...VIEW, only: ["content.dev-text"], out }, quiet);
    const counts = /Severity: (\d+ errors?, \d+ warnings?)/.exec(result.lines.join("\n"))?.[1];

    expect(counts).toMatch(/^[1-9]\d* errors?/);
    expect(await readFile(join(out, "report.md"), "utf8")).toContain(`${counts},`);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

it("should_fail_and_name_the_config_key_when_a_click_lands_on_a_missing_page", async () => {
  const url = await admin(
    '<div data-slot="empty"><div data-slot="empty-header"><div role="heading" aria-level="1">Page not found</div></div></div>',
  );

  const result = await checkUi({ url, ...VIEW, only: ["route.not-found"] }, quiet);

  expect(result.failed).toBe(true);
  expect(result.lines.join("\n")).toContain("parent: { resource, field }");
});

function resource(name: string) {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [
      {
        name: "id",
        label: "ID",
        type: "string" as const,
        required: true,
        nullable: false,
        readOnly: true,
      },
    ],
    operations: { list: true, get: true, create: false, update: false, delete: false },
    source: "openapi" as const,
  };
}

it("should_fail_when_the_menu_lists_a_resource_its_metadata_puts_inside_a_parent", async () => {
  const url = await admin(
    '<div data-slot="sidebar" data-state="expanded"><nav><ul><li><a href="/trips">Trips</a></li><li><a href="/invites">Invites</a></li></ul></nav></div><h1>Trips</h1>',
  );
  const { directory, installation } = await createApp({
    resources: [resource("trips"), resource("invites")],
  });
  await writeFile(
    join(directory, "src/admin.config.ts"),
    `export const installation = ${JSON.stringify(installation)};\nexport const overrides = { resources: { invites: { role: "child", parent: { resource: "trips" } } } };\nexport const restOptions = {};\n`,
  );

  const result = await checkUi(
    {
      url,
      dir: directory,
      viewports: "1280x800",
      schemes: "light",
      sidebars: "expanded",
      only: ["nav.child-in-menu"],
    },
    quiet,
  );

  expect(result.failed).toBe(true);
  expect(result.lines.join("\n")).toContain('"invites" belongs inside "trips"');
  expect(result.lines.join("\n")).toContain("admigo upgrade --navigation rewrite");
});

it("should_name_the_upgrade_command_when_the_menu_breaks_its_budget", async () => {
  const items = Array.from(
    { length: 10 },
    (_, index) => `<li><a href="/page-${String(index)}">Page ${String(index)}</a></li>`,
  ).join("");
  const url = await admin(
    `<div data-slot="sidebar" data-state="expanded"><nav><ul>${items}</ul></nav></div><h1>Pages</h1>`,
  );

  const result = await checkUi(
    {
      url,
      routes: ["/"],
      viewports: "1280x800",
      schemes: "light",
      sidebars: "expanded",
      only: ["nav.budget"],
    },
    quiet,
  );

  expect(result.failed).toBe(true);
  expect(result.lines.join("\n")).toContain("admigo upgrade --navigation rewrite");
});

it("should_say_the_menu_rules_need_the_crawl_when_routes_are_given", async () => {
  const url = await admin('<button style="height:30px">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["nav.child-in-menu"] }, quiet);

  expect(result.lines.join("\n")).toContain(
    "Menu rules (nav.child-in-menu, nav.monitor-as-table, nav.orphan-page) did not run",
  );
});

it("should_not_mention_the_menu_rules_when_none_of_them_was_asked_for", async () => {
  const url = await admin('<button style="height:30px">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"] }, quiet);

  expect(result.lines.join("\n")).not.toContain("Menu rules");
});

it("should_skip_the_rules_the_project_turns_off", async () => {
  const url = await admin('<button style="height:44px">Save</button>');

  const result = await checkUi({ url, ...VIEW, skip: ["scale.control"] }, quiet);

  expect(result.lines.join("\n")).not.toContain("scale.control");
});

it("should_say_loudly_when_accessibility_checks_cannot_run", async () => {
  const url = await admin('<button style="height:30px">Save</button>');

  const result = await checkUi({ url, ...VIEW, only: ["scale.control"] }, { ...quiet, axe: false });

  expect(result.lines[0]).toMatch(/^Accessibility checks did not run/);
  expect(result.lines[0]).toContain("@axe-core/playwright");
});

it(
  "should_sign_in_through_the_admin_form_before_checking",
  async () => {
    const signIn = page(
      '<form id="f"><input autocomplete="username" name="u" style="box-sizing:border-box;height:30px"><input type="password" autocomplete="current-password" name="p" style="box-sizing:border-box;height:30px"><button type="submit" style="height:30px">Sign in</button></form><script>document.getElementById("f").addEventListener("submit",(e)=>{e.preventDefault();if(e.target.u.value==="ada"&&e.target.p.value==="secret"){sessionStorage.setItem("auth","1");location.href="/";}})</script>',
    );
    const home = page('<button style="height:44px">Save</button>');
    const url = await api((request, response) => {
      response.setHeader("content-type", "text/html");
      response.end(
        request.url?.startsWith("/sign-in")
          ? signIn
          : `<script>if(!sessionStorage.getItem("auth"))location.replace("/sign-in")</script>${home}`,
      );
    });

    const result = await checkUi(
      { url, ...VIEW, only: ["scale.control"], signIn: { username: "ada", password: "secret" } },
      quiet,
    );

    expect(result.violations).toBeGreaterThan(0);
  },
  CHECK_BUDGET_MS + SIGN_IN_WAITS_MS,
);

it("should_check_the_menu_when_the_admin_has_no_saved_answers", async () => {
  const url = await admin(
    '<div data-slot="sidebar" data-state="expanded"><nav><ul><li><a href="/trips">Trips</a></li><li><a href="/invites">Invites</a></li></ul></nav></div><h1>Trips</h1>',
  );
  const { directory } = await createApp({ resources: [resource("trips"), resource("invites")] });
  await writeFile(
    join(directory, "src/admin.config.ts"),
    `export const overrides = { resources: { invites: { role: "child", parent: { resource: "trips" } } } };\nexport const restOptions = {};\n`,
  );
  await rm(join(directory, "src/admin.policy.ts"));

  const result = await checkUi(
    {
      url,
      dir: directory,
      viewports: "1280x800",
      schemes: "light",
      sidebars: "expanded",
      only: ["nav.child-in-menu"],
    },
    quiet,
  );

  expect(result.lines.join("\n")).toContain('"invites" belongs inside "trips"');
});

it("should_name_the_config_relative_to_the_project_when_it_does_not_load", async () => {
  const url = await admin('<button style="height:44px">Save</button>');
  const { directory } = await createApp();
  await writeFile(join(directory, "src/admin.config.ts"), "export const overrides = {;\n");
  const logged: string[] = [];

  await checkUi(
    { url, cwd: directory, ...VIEW, only: ["scale.control"] },
    { log: (line) => logged.push(line) },
  );

  expect(logged.join("\n")).toContain("src/admin.config.ts did not load");
  expect(logged.join("\n")).not.toContain(directory);
});

it("should_suggest_passing_the_url_when_saved_answers_are_missing", async () => {
  const { directory } = await createApp();
  await writeFile(
    join(directory, "src/admin.config.ts"),
    "export const overrides = {};\nexport const restOptions = {};\n",
  );

  await expect(checkUi({ cwd: directory, ...VIEW }, quiet)).rejects.toThrow(
    /export const installation[\s\S]*admigo check ui <url>/,
  );
});
