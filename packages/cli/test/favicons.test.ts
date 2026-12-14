import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { theme } from "../src/commands/theme.js";
import { loadApp } from "../src/config/load.js";
import { FAVICON_QUESTION, chooseFavicons } from "../src/interview/favicons.js";
import type { Prompter } from "../src/interview/run.js";
import { defaults } from "../src/interview/state.js";
import { createApp, quiet } from "./helpers.js";

const MAIN = "src/app/main.tsx";

function answering(choice: string, seen: string[] = []): Prompter {
  return {
    text: async (_message, value) => value,
    select: async (message, options, initial) => {
      seen.push(message);
      return message === FAVICON_QUESTION ? choice : (initial ?? options[0]!.value);
    },
    confirm: async () => true,
    note: () => {},
  };
}

const refuse: Prompter = {
  text: () => Promise.reject(new Error("unexpected prompt")),
  select: () => Promise.reject(new Error("unexpected prompt")),
  confirm: () => Promise.reject(new Error("unexpected prompt")),
  note: () => {},
};

async function main(directory: string) {
  return readFile(join(directory, MAIN), "utf8");
}

it("should_name_google_and_the_domains_it_receives_when_asking_about_site_icons", async () => {
  expect(FAVICON_QUESTION).toBe(
    "Show site icons for website values? Icons load from Google's favicon service (this sends each domain to Google)",
  );
  const seen: string[] = [];
  expect(await chooseFavicons({}, answering("google", seen))).toBe("google");
  expect(await chooseFavicons({}, answering("off"))).toBe("off");
  expect(seen).toEqual([FAVICON_QUESTION]);
});

it("should_keep_site_icons_off_without_asking_when_defaults_are_accepted", async () => {
  expect(await chooseFavicons({ yes: true }, refuse)).toBe("off");
  expect(await chooseFavicons({ yes: true, current: "google" }, refuse)).toBe("google");
  expect(await chooseFavicons({ favicons: "google" }, refuse)).toBe("google");
});

it("should_reject_an_unknown_favicon_provider", async () => {
  await expect(chooseFavicons({ favicons: "bing" }, refuse)).rejects.toThrow(
    "Unknown favicon provider bing. Use off or google.",
  );
});

it("should_load_nothing_external_and_record_off_when_init_runs_with_yes", async () => {
  const { directory } = await createApp();
  expect(await main(directory)).not.toContain("favicons");
  expect((await loadApp(directory)).installation.defaults.favicons).toBe("off");
});

it("should_write_the_google_provider_into_the_app_display_when_chosen_at_install", async () => {
  const { directory } = await createApp({ favicons: "google" });
  expect(await main(directory)).toMatch(/display=\{\{\s*favicons: "google"/);
  expect((await loadApp(directory)).installation.defaults.favicons).toBe("google");
});

it("should_take_the_site_icon_answer_from_the_saved_installation_answers", async () => {
  const { directory } = await createApp({
    answers: {
      defaults: { ...defaults("admin", "http://localhost:8000").defaults, favicons: "google" },
    },
  });
  expect(await main(directory)).toContain('favicons: "google"');
});

it("should_switch_site_icons_on_and_off_with_theme_and_keep_the_answers_in_step", async () => {
  const { directory } = await createApp();
  await theme({ cwd: directory, favicons: "google", yes: true }, quiet);
  expect(await main(directory)).toContain('favicons: "google"');
  expect((await loadApp(directory)).installation.defaults.favicons).toBe("google");
  await theme({ cwd: directory, favicons: "off", yes: true }, quiet);
  expect(await main(directory)).not.toContain("favicons");
  expect((await loadApp(directory)).installation.defaults.favicons).toBe("off");
});

it("should_ask_about_site_icons_when_theme_runs_interactively", async () => {
  const { directory } = await createApp();
  const seen: string[] = [];
  await theme({ cwd: directory }, { log: () => {}, prompt: answering("google", seen) });
  expect(seen).toContain(FAVICON_QUESTION);
  expect(await main(directory)).toContain('favicons: "google"');
});

it("should_keep_a_custom_provider_when_theme_switches_site_icons_off", async () => {
  const { directory } = await createApp();
  const path = join(directory, MAIN);
  const custom = (await main(directory)).replace(
    "admin={admin}",
    "admin={admin}\n      display={{ favicons: (domain) => `https://icons.example.test/${domain}.png` }}",
  );
  await writeFile(path, custom);
  const lines: string[] = [];
  await theme({ cwd: directory, favicons: "off", yes: true }, { log: (line) => lines.push(line) });
  expect(await main(directory)).toContain("icons.example.test");
  expect(lines.join("\n")).toContain(`${MAIN} sets its own favicons provider; it was left as is.`);
});
