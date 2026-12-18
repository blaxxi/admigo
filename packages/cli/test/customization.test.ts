import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { customizationReport } from "../src/checks/customization.js";
import { createApp } from "./config-fixture.js";

async function appFile(directory: string, name: string, text: string) {
  const path = join(directory, "src", name);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
}

it("should_flag_british_spelling_in_labels_and_copy", async () => {
  const { directory } = await createApp();
  await appFile(directory, "app/main.tsx", 'const a = "Colour";\nconst b = "Order cancelled";\n');
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("Colour");
  expect(report).toContain("cancelled");
  expect(report).toMatch(/American/i);
});

it("should_flag_native_date_and_color_inputs_in_custom_code", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/field.tsx",
    'export const F = () => (\n  <div>\n    <input type="date" />\n    <input type="color" />\n  </div>\n);\n',
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("date");
  expect(report).toContain("color");
  expect(report).toMatch(/picker/i);
});

it("should_flag_a_native_details_disclosure_in_custom_code", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "pages/importer.tsx",
    "export const P = () => (\n  <details open>\n    <summary>Hide the input</summary>\n  </details>\n);\n",
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("src/pages/importer.tsx:2");
  expect(report).toContain("<details>");
  expect(report).toContain("Disclosure");
});

it("should_flag_raw_hex_colors_outside_the_theme_file", async () => {
  const { directory } = await createApp();
  await appFile(directory, "app/card.tsx", 'export const s = { color: "#ff0000" };\n');
  await appFile(directory, "app/theme.css", ":root { --admigo-accent: #5b21b6; }\n");
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("#ff0000");
  expect(report).not.toContain("#5b21b6");
  expect(report).toMatch(/token/i);
});

it("should_flag_duplicate_navigation_icon_overrides", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/main.tsx",
    'const display = { icons: { tasks: "task", projects: "task", members: "member" } };\n',
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain('icon "task" is set for tasks, projects');
  expect(report).toMatch(/distinct|duplicate/i);
});

it("should_flag_the_same_icon_element_set_for_two_navigation_items", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/display.tsx",
    "const display = {\n  icons: {\n    proxies: <HugeiconsIcon icon={Router01Icon} />,\n    hosts: <HugeiconsIcon  icon={Router01Icon} />,\n    colors: <HugeiconsIcon icon={PaintBoardIcon} />,\n  },\n};\n",
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("is set for proxies, hosts");
  expect(report).not.toContain("PaintBoardIcon");
});

it("should_report_clean_when_customization_keeps_the_design", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/main.tsx",
    'const display = { icons: { tasks: "task", projects: "project" } };\nconst a = "Color";\n',
  );
  await appFile(directory, "app/theme.css", ":root { --admigo-accent: oklch(0.5 0.2 268); }\n");
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toMatch(/no British|no native|no raw hex|distinct|keeps/i);
  expect(report).not.toMatch(/Colour|#ff0000/);
});

it("should_ignore_generated_files_and_id_chips_when_scanning", async () => {
  const { directory } = await createApp();
  await appFile(directory, "shared/api/schemas.ts", 'export const c = "#ff0000";\n');
  await appFile(directory, "app/list.tsx", 'const chip = "#106";\nconst title = "Color";\n');
  const report = (await customizationReport(directory)).join("\n");
  expect(report).not.toContain("#ff0000");
  expect(report).not.toContain("#106");
});
it("should_suggest_the_american_form_with_its_location", async () => {
  const { directory } = await createApp();
  await appFile(directory, "app/main.tsx", 'const x = 1;\nconst label = "Favourite colours";\n');
  const report = (await customizationReport(directory)).join("\n");
  expect(report).toContain("src/app/main.tsx:2");
  expect(report).toContain('"Favorite"');
  expect(report).toContain('"colors"');
});

it("should_leave_identifiers_keys_and_imports_alone", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/main.tsx",
    'import "./colour.css";\nconst overrides = { hidden: ["colour"], labels: { colour: "Color" } };\n',
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).not.toMatch(/colour/);
});

it("should_allow_hex_in_custom_property_definitions_and_selectors", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "app/extra.css",
    ":root { --brand-ink: #1f2937; }\n#root .card { color: var(--brand-ink); }\n.note { border: 1px solid #ddd; }\n",
  );
  const report = (await customizationReport(directory)).join("\n");
  expect(report).not.toContain("#1f2937");
  expect(report).not.toContain("#root");
  expect(report).toContain("src/app/extra.css:3");
  expect(report).toContain("#ddd");
});

const PAGE_HEAD = '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n';

it("should_flag_a_page_that_leaves_the_color_scheme_to_the_bundle", async () => {
  const { directory } = await createApp();
  await writeFile(join(directory, "index.html"), `${PAGE_HEAD}  </head>\n</html>\n`);

  const report = (await customizationReport(directory)).join("\n");

  expect(report).toMatch(/Page: index\.html:\d+: .*color-scheme/);
});

it("should_report_a_clean_page_when_it_names_its_color_scheme", async () => {
  const { directory } = await createApp();
  await writeFile(
    join(directory, "index.html"),
    `${PAGE_HEAD}    <meta name="color-scheme" content="light dark" />\n  </head>\n</html>\n`,
  );

  const report = (await customizationReport(directory)).join("\n");

  expect(report).toContain("Page: index.html names its color scheme");
});

it("should_skip_adapter_wiring_and_saved_answers_when_checking_spelling", async () => {
  const { directory } = await createApp();
  await appFile(
    directory,
    "admin.config.ts",
    'export const installation = { audience: "Organisation staff" };\nexport const overrides = { resources: { trips: { label: "Cancelled trips" } } };\nexport const restOptions = { metadata: { values: ["CANCELLED"] } };\n',
  );

  const report = (await customizationReport(directory)).join("\n");

  expect(report).toContain('"Cancelled" is British English');
  expect(report).not.toContain("CANCELLED");
  expect(report).not.toContain("Organisation");
});
