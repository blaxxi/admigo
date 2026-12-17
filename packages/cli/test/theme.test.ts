import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { THEME_PRESETS } from "@admigo/ui/theme";
import { describe, expect, it } from "vitest";
import { components, componentsText } from "../src/commands/components.js";
import { doctor } from "../src/commands/doctor.js";
import { LAYOUT_FILE, THEME_FILE, shellOf, theme } from "../src/commands/theme.js";
import type { Prompter } from "../src/interview/run.js";
import { interviewLook, layoutText, readChoice, withSignIn } from "../src/theme/look.js";
import type { SignInLayout } from "../src/theme/look.js";
import { createApp as createConfiguredApp } from "./config-fixture.js";
import { createApp as initApp, input, project, quiet } from "./helpers.js";

const USER_RULE = ".dark {\n  --text-secondary: oklch(0.75 0 0);\n}\n";
const UNREADABLE = "oklch(0.88 0.08 95)";
const OWN_LAYOUT = "export function Layout() {\n  return null;\n}\n";
const SITES = fileURLToPath(new URL("fixtures/sites/", import.meta.url));
const PLAIN_SITE = join(SITES, "plain");
const BARE_SITE = join(SITES, "bare");
const TEAL = "oklch(0.53 0.09 195)";
const DEMOS = [
  ["../../../examples/lumen-store/admin", "linen", "sidebar", undefined],
  ["../../../examples/teamflow/admin", "graphite", "rail", TEAL],
  ["../../../examples/fleetwatch/admin", "field", "top", undefined],
] as const;

function presetChoice(id: string) {
  const found = THEME_PRESETS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(id);
  return found.choice;
}

function scripted(answers: Readonly<Record<string, string | boolean>>, seen: string[]): Prompter {
  return {
    text: async (message, value) => {
      seen.push(message);
      const answer = answers[message];
      return typeof answer === "string" ? answer : value;
    },
    select: async (message, options, initial) => {
      seen.push(message);
      const answer = answers[message];
      return typeof answer === "string" ? answer : (initial ?? options[0]?.value ?? "");
    },
    confirm: async (message) => {
      seen.push(message);
      return answers[message] === true;
    },
    note: () => {},
  };
}

async function createApp(options: Parameters<typeof initApp>[0]): Promise<string> {
  return (await initApp(options)).directory;
}

async function read(directory: string, file: string): Promise<string> {
  return readFile(join(directory, file), "utf8");
}

describe("look at install", () => {
  it("should_write_theme_and_layout_when_init_gets_a_preset_and_shell", async () => {
    const directory = await createApp({ input, source: "openapi", preset: "field", shell: "top" });

    const css = await read(directory, THEME_FILE);
    const layout = await read(directory, LAYOUT_FILE);

    expect(readChoice(css)).toEqual(presetChoice("field"));
    expect(await shellOf(layout)).toBe("top");
    expect(await read(directory, "src/app/main.tsx")).toContain('import "./theme.css";');
  });

  it("should_write_the_default_look_when_init_runs_with_yes", async () => {
    const directory = await createApp({ input, source: "openapi" });

    expect(readChoice(await read(directory, THEME_FILE))).toEqual(presetChoice("harbor"));
    expect(await shellOf(await read(directory, LAYOUT_FILE))).toBe("sidebar");
  });

  it("should_ask_for_look_accent_fonts_and_shell_when_interactive", async () => {
    const seen: string[] = [];
    const prompt = scripted(
      {
        "Pick a look": "plum",
        "Accent color": "custom",
        "Accent color (oklch or hex)": "#1d6f5f",
        "Change fonts or corner radius?": true,
        "Interface font": "inter",
        "Corner radius": "4",
        "Navigation layout": "rail",
        "Color scheme": "dark",
      },
      seen,
    );

    const look = await interviewLook(prompt);

    expect(look.shell).toBe("rail");
    expect(look.scheme).toBe("dark");
    expect(look.choice).toMatchObject({ neutral: "mauve", sans: "inter", radius: 4 });
    expect(look.choice.accent).toMatch(/^oklch\(0\.\d+ 0\.\d+ \d+\)$/);
    expect(seen).toContain("Code and ID font");
  });

  it("should_offer_a_readable_accent_when_the_picked_accent_fails_contrast", async () => {
    const seen: string[] = [];
    const prompt = scripted(
      { "Accent color": "custom", "Accent color (oklch or hex)": UNREADABLE },
      seen,
    );
    const confirm = prompt.confirm;
    const accepting: Prompter = {
      ...prompt,
      confirm: async (message) => message.startsWith("Use ") || confirm(message),
    };

    const look = await interviewLook(accepting);

    expect(look.choice.accent).not.toBe(UNREADABLE);
    expect(look.choice.accent).toMatch(/^oklch\(/);
  });
});

describe("sign-in layout", () => {
  const SPLIT: SignInLayout = {
    id: "split",
    label: "Split",
    summary: "Form beside a brand panel",
    file: "src/app/sign-in.tsx",
    source: "export function SignIn() {\n  return null;\n}\n",
  };

  it("should_ask_for_the_sign_in_screen_when_layouts_are_published", async () => {
    const seen: string[] = [];

    const look = await interviewLook(
      scripted({ "Sign-in screen": "split" }, seen),
      {},
      {
        layouts: [SPLIT],
      },
    );

    expect(look.signIn).toEqual(SPLIT);
  });

  it("should_offer_every_catalog_layout_when_no_layouts_are_given", async () => {
    const seen: string[] = [];

    const look = await interviewLook(scripted({ "Sign-in screen": "backdrop" }, seen));

    expect(look.signIn?.id).toBe("backdrop");
    expect(look.signIn?.source).toContain('layout="backdrop"');
  });

  it("should_skip_the_sign_in_question_when_no_layouts_are_published", async () => {
    const seen: string[] = [];

    const look = await interviewLook(scripted({}, seen), {}, { layouts: [] });

    expect(look.signIn).toBeUndefined();
    expect(seen).not.toContain("Sign-in screen");
  });

  it("should_wire_the_sign_in_file_into_main_when_a_layout_is_picked", () => {
    const main = 'import { Layout } from "./layout";\n<AdmigoApp layout={Layout} />';

    const wired = withSignIn(main, SPLIT);

    expect(wired).toContain('import { SignIn } from "./sign-in";');
    expect(wired).toContain("signIn={SignIn}");
  });
});

describe("color scheme at install", () => {
  it("should_offer_light_and_dark_with_a_switch_by_default", async () => {
    const directory = await createApp({ input, source: "openapi" });

    expect(await read(directory, LAYOUT_FILE)).not.toContain("themeSwitch");
    expect(await read(directory, "src/admin.config.ts")).toContain('look: "switch"');
    expect(await read(directory, "src/app/main.tsx")).toContain(
      "colorScheme={installation.defaults.look",
    );
  });

  it.each(["light", "dark", "system"] as const)(
    "should_pin_the_scheme_and_drop_the_header_switch_when_init_gets_%s",
    async (scheme) => {
      const directory = await createApp({ input, source: "openapi", shell: "rail", scheme });

      const layout = await read(directory, LAYOUT_FILE);
      expect(layout).toContain("<Header themeSwitch={false} />");
      expect(await shellOf(layout)).toBe("rail");
      expect(layout.replace(/\s+/g, "")).toBe(
        (await layoutText("rail", scheme)).replace(/\s+/g, ""),
      );
      expect(await read(directory, "src/admin.config.ts")).toContain(`look: "${scheme}"`);
      expect(await read(directory, "index.html")).toContain(
        `<meta name="color-scheme" content="${scheme === "system" ? "light dark" : scheme}" />`,
      );
    },
  );

  it("should_pin_the_scheme_in_config_and_layout_when_theme_reruns", async () => {
    const directory = await createApp({ input, source: "openapi" });

    await theme({ cwd: directory, scheme: "light" }, quiet);

    expect(await read(directory, LAYOUT_FILE)).toContain("<Header themeSwitch={false} />");
    expect(await read(directory, "src/admin.config.ts")).toContain('look: "light"');

    await theme({ cwd: directory, scheme: "switch" }, quiet);

    expect(await read(directory, LAYOUT_FILE)).not.toContain("themeSwitch");
    expect(await read(directory, "src/admin.config.ts")).toContain('look: "switch"');
  });

  it("should_keep_the_page_color_scheme_in_step_when_theme_reruns", async () => {
    const directory = await createApp({ input, source: "openapi" });

    await theme({ cwd: directory, scheme: "dark" }, quiet);

    const html = await read(directory, "index.html");
    expect(html).toContain('<meta name="color-scheme" content="dark" />');
    expect(html.match(/name="color-scheme"/g)).toHaveLength(1);
  });
});

describe("admigo theme", () => {
  it("should_rewrite_only_the_managed_block_when_rerun", async () => {
    const directory = await createApp({ input, source: "openapi" });
    const path = join(directory, THEME_FILE);
    await writeFile(path, `${await readFile(path, "utf8")}\n${USER_RULE}`);

    await theme({ cwd: directory, preset: "graphite" }, quiet);

    const css = await readFile(path, "utf8");
    expect(css).toContain(USER_RULE.trim());
    expect(readChoice(css)).toEqual(presetChoice("graphite"));
  });

  it("should_switch_an_untouched_layout_when_shell_changes", async () => {
    const directory = await createApp({ input, source: "openapi" });

    await theme({ cwd: directory, shell: "rail" }, quiet);

    expect(await shellOf(await read(directory, LAYOUT_FILE))).toBe("rail");
  });

  it("should_keep_an_edited_layout_and_print_the_snippet_when_shell_changes", async () => {
    const directory = await createApp({ input, source: "openapi" });
    await writeFile(join(directory, LAYOUT_FILE), OWN_LAYOUT);
    const lines: string[] = [];

    await theme({ cwd: directory, shell: "top" }, { log: (line) => lines.push(line) });

    expect(await read(directory, LAYOUT_FILE)).toBe(OWN_LAYOUT);
    expect(lines.join("\n")).toContain("<TopBar />");
  });

  it("should_tint_the_active_navigation_item_when_asked_by_flag", async () => {
    const directory = await createApp({ input, source: "openapi" });

    await theme({ cwd: directory, navActive: "accent" }, quiet);

    expect(readChoice(await read(directory, THEME_FILE))?.navActive).toBe("accent");
  });

  it("should_report_suggested_values_when_the_accent_is_unreadable", async () => {
    const directory = await createApp({ input, source: "openapi" });
    const lines: string[] = [];

    await theme({ cwd: directory, accent: UNREADABLE }, { log: (line) => lines.push(line) });

    expect(lines.some((line) => line.includes("Set --admigo-accent to oklch("))).toBe(true);
  });
});

describe("look from the project's site at install", () => {
  it("should_match_the_site_when_init_finds_a_style_source_in_the_project", async () => {
    const root = await project();
    await cp(PLAIN_SITE, root, { recursive: true });

    const { directory } = await initApp({ cwd: root, input, source: "openapi" });

    expect(readChoice(await read(directory, THEME_FILE))?.source).toContain("assets/site.css");
    expect(await read(directory, "public/brand/mark.svg")).toContain("<svg");
    expect(await read(directory, "src/app/main.tsx")).toContain(
      'brand={{ name: "Northwind Tea", logoUrl: "/brand/mark.svg" }}',
    );
  });

  it("should_use_the_preset_when_init_gets_a_preset_and_the_project_has_a_site", async () => {
    const root = await project();
    await cp(PLAIN_SITE, root, { recursive: true });

    const { directory } = await initApp({ cwd: root, input, source: "openapi", preset: "linen" });

    expect(readChoice(await read(directory, THEME_FILE))).toEqual(presetChoice("linen"));
  });

  it("should_match_the_given_site_when_init_runs_with_from", async () => {
    const directory = await createApp({ input, source: "openapi", from: PLAIN_SITE });

    expect(readChoice(await read(directory, THEME_FILE))?.sans).toEqual(
      expect.objectContaining({ family: "Fira Sans" }),
    );
  });
});

describe("admigo theme --from", () => {
  it("should_write_the_site_look_and_logo_when_theme_runs_with_from", async () => {
    const directory = await createApp({ input, source: "openapi" });

    await theme({ cwd: directory, from: PLAIN_SITE }, quiet);

    const choice = readChoice(await read(directory, THEME_FILE));
    expect(choice?.sans).toEqual(expect.objectContaining({ family: "Fira Sans" }));
    expect(choice?.source).toContain("assets/site.css");
    expect(await read(directory, "public/brand/mark.svg")).toContain("<svg");
    expect(await read(directory, "src/app/main.tsx")).toMatch(
      /brand=\{\{ name: "[^"]+", logoUrl: "\/brand\/mark\.svg" \}\}/,
    );
  });

  it("should_leave_an_edited_layout_alone_when_only_the_look_changes", async () => {
    const directory = await createApp({ input, source: "openapi" });
    await writeFile(join(directory, LAYOUT_FILE), OWN_LAYOUT);
    const lines: string[] = [];

    await theme({ cwd: directory, from: PLAIN_SITE }, { log: (line) => lines.push(line) });

    expect(await read(directory, LAYOUT_FILE)).toBe(OWN_LAYOUT);
    expect(lines.join("\n")).not.toContain(LAYOUT_FILE);
  });

  it("should_keep_the_admin_name_when_theme_matches_a_site", async () => {
    const directory = await createApp({ input, source: "openapi" });
    const before = /brand=\{\{ name: "([^"]+)"/.exec(
      await read(directory, "src/app/main.tsx"),
    )?.[1];

    await theme({ cwd: directory, from: PLAIN_SITE }, quiet);

    expect(await read(directory, "src/app/main.tsx")).toContain(`name: "${before ?? ""}"`);
  });

  it("should_keep_the_look_and_explain_when_the_site_has_no_tokens", async () => {
    const directory = await createApp({ input, source: "openapi" });
    const lines: string[] = [];

    await theme({ cwd: directory, from: BARE_SITE }, { log: (line) => lines.push(line) });

    expect(lines.join("\n")).toMatch(/No brand color was found/);
    expect(readChoice(await read(directory, THEME_FILE))).toEqual(presetChoice("harbor"));
  });

  it("should_offer_the_site_first_when_the_project_has_a_style_source", async () => {
    const directory = await createApp({ input, source: "openapi" });
    const seen: string[] = [];
    const options: string[] = [];
    const prompt = scripted({}, seen);

    await theme(
      { cwd: directory, from: PLAIN_SITE },
      {
        log: () => {},
        prompt: {
          ...prompt,
          select: async (message, choices, initial) => {
            if (message === "Pick a look") options.push(...choices.map(({ label }) => label));
            return prompt.select(message, choices, initial);
          },
        },
      },
    );

    expect(options[0]).toMatch(/^Match this project's site/);
    expect(readChoice(await read(directory, THEME_FILE))?.source).toContain("assets/site.css");
  });
});

describe("doctor theme check", () => {
  it("should_report_the_active_source_when_theme_was_matched_to_a_site", async () => {
    const directory = await createApp({ input, source: "openapi" });
    await theme({ cwd: directory, from: PLAIN_SITE }, quiet);

    const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");

    expect(report).toMatch(/Theme source: matched from assets\/site\.css/);
  });

  it("should_report_the_preset_when_theme_uses_one", async () => {
    const directory = await createApp({ input, source: "openapi", preset: "plum" });

    const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");

    expect(report).toContain("Theme source: Plum preset");
  });

  it("should_report_contrast_failures_when_theme_css_has_unreadable_overrides", async () => {
    const { directory } = await createConfiguredApp();
    await mkdir(join(directory, "src/app"), { recursive: true });
    await writeFile(
      join(directory, THEME_FILE),
      `@layer admigo-theme {\n  :root {\n    --admigo-accent: ${UNREADABLE};\n  }\n}\n`,
    );

    const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");

    expect(report).toContain("Contrast light: primary on background");
  });

  it("should_pass_the_theme_when_theme_css_uses_a_preset", async () => {
    const { directory } = await createConfiguredApp();

    const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");

    expect(report).toContain("Theme: no src/app/theme.css");
  });
});

describe("demos", () => {
  it.each(DEMOS)(
    "should_use_cli_output_when_reading_demo_theme_and_layout (%s)",
    async (path, id, shell, accent) => {
      const directory = new URL(`${path}/`, import.meta.url).pathname;

      const css = await read(directory, THEME_FILE);
      const layout = await read(directory, LAYOUT_FILE);

      expect(readChoice(css)).toEqual({ ...presetChoice(id), ...(accent && { accent }) });
      expect(await shellOf(layout)).toBe(shell);
      expect(layout.replace(/\s+/g, "")).toBe((await layoutText(shell)).replace(/\s+/g, ""));
    },
  );
});

describe("admigo components", () => {
  it("should_list_every_block_with_an_import_when_printing_components", () => {
    const blocks = components({}, quiet);

    const text = componentsText();

    for (const block of blocks)
      expect(text).toContain(`import { ${block.name} } from "@admigo/ui";`);
  });

  it("should_print_json_for_agents_when_json_is_requested", () => {
    const lines: string[] = [];

    components({ json: true }, { log: (line) => lines.push(line) });

    const printed: unknown = JSON.parse(lines.join("\n"));
    expect(printed).toEqual({
      components: components({}, quiet),
      kinds: expect.arrayContaining([expect.objectContaining({ name: "color" })]),
    });
  });

  it("should_explain_field_kinds_when_printing_components", () => {
    const text = componentsText();

    expect(text).toContain('import { defineKind } from "@admigo/ui";');
    expect(text).toContain("<AdmigoApp kinds={[");
    expect(text).toContain('kind: "color"');
  });
});
