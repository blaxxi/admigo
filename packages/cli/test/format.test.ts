import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { chooseFormat, formatPresets } from "../src/interview/format.js";
import type { Prompter } from "../src/interview/run.js";
import { init } from "../src/commands/init.js";
import { loadApp } from "../src/config/load.js";
import { doctor } from "../src/commands/doctor.js";
import { project, quiet } from "./helpers.js";

function answering(choice: string, texts: Record<string, string> = {}): Prompter {
  return {
    text: async (message, value) =>
      texts[Object.keys(texts).find((key) => message.includes(key)) ?? ""] ?? value,
    select: async (message, options) =>
      message.startsWith("Numbers and dates") ? choice : options[0]!.value,
    confirm: async () => true,
    note: () => {},
  };
}

it("should_offer_browser_and_fixed_presets_when_asking_about_formats", async () => {
  expect(await chooseFormat({}, answering("european"))).toEqual(formatPresets.european);
  expect(await chooseFormat({}, answering("browser"))).toBe("browser");
  expect(formatPresets.european).toMatchObject({ date: "dd.MM.yyyy", hour12: false });
  expect(formatPresets.us).toMatchObject({ date: "MM/dd/yyyy", hour12: true });
  expect(formatPresets.iso).toMatchObject({ date: "yyyy-MM-dd" });
});

it("should_build_a_custom_format_from_the_answers", async () => {
  expect(
    await chooseFormat({}, answering("custom", { Locale: "pl-PL", "Date pattern": "dd.MM.yyyy" })),
  ).toEqual({ locale: "pl-PL", date: "dd.MM.yyyy", dateTime: "dd.MM.yyyy HH:mm", hour12: false });
});

it("should_take_the_format_flag_without_asking", async () => {
  const fail = () => {
    throw new Error("unexpected prompt");
  };
  expect(
    await chooseFormat({ format: "us" }, { text: fail, select: fail, confirm: fail, note: fail }),
  ).toEqual(formatPresets.us);
  expect(await chooseFormat({ yes: true }, undefined)).toBe("browser");
});

it("should_save_the_format_and_show_it_in_doctor", async () => {
  const cwd = await project();
  const { directory } = await init({ cwd, yes: true, install: false, format: "european" }, quiet);
  expect((await loadApp(directory)).installation.defaults.format).toEqual(formatPresets.european);
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain("Formats: fixed");
  expect(report).toContain("dd.MM.yyyy");
});

it("should_show_the_zone_and_format_pinned_in_the_app_shell", async () => {
  const cwd = await project();
  const { directory } = await init({ cwd, yes: true, install: false }, quiet);
  const main = join(directory, "src/app/main.tsx");
  const text = await readFile(main, "utf8");
  await writeFile(
    main,
    text.replace(
      /<AdmigoApp\b/,
      `<AdmigoApp\n      format={{\n        locale: 'en-US',\n        timeZone: 'UTC',\n        dateTime: "MMM d, yyyy, h:mm a 'UTC'",\n      }}`,
    ),
  );
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).not.toContain("follow each user's browser");
  expect(report).toContain(
    "Formats: fixed (numbers en-US, date-times MMM d, yyyy, h:mm a 'UTC', time zone UTC)",
  );
});
