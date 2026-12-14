import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { loadApp } from "../src/config/load.js";
import { reviewNavigation, settleNavigation } from "../src/generation/navigation.js";
import type { Prompter } from "../src/interview/run.js";
import { createApp, resource } from "./config-fixture.js";

const ROLES = {
  invites: { role: "child", parent: { resource: "trips", field: "tripId" } },
  cars: { role: "monitor" },
  prices: { role: "reference" },
  rates: { role: "reference" },
};

const MIXED = `export const display = {
  navigation: [
    { label: "People", items: ["users", "trips", "invites"] },
    { label: "Data", items: ["cars", "prices", "rates"] },
  ],
  icons: { users: "people" },
};
`;

const WORK = ["tasks", "projects", "boards", "sprints", "goals", "notes", "files", "labels"];

async function app(navigation: string, names: readonly string[], roles: object = ROLES) {
  const { directory, installation } = await createApp({
    resources: names.map((name) => resource(name, ["id", "name", "tripId"])),
  });
  await writeFile(
    join(directory, "src/admin.config.ts"),
    `export const installation = ${JSON.stringify(installation)};\nexport const overrides = { resources: ${JSON.stringify(roles)} };\nexport const restOptions = {};\n`,
  );
  await mkdir(join(directory, "src/app"), { recursive: true });
  const path = join(directory, "src/app/display.ts");
  await writeFile(path, navigation);
  const { resolved } = await loadApp(directory);
  return { directory, path, resources: resolved.resources };
}

const MIXED_NAMES = ["users", "trips", "invites", "cars", "prices", "rates"];

function prompter(choice: string): Prompter & { readonly asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    text: async (_message, value) => value,
    select: async (message) => {
      asked.push(message);
      return choice;
    },
    confirm: async () => true,
    note: () => {},
  };
}

it("should_name_children_and_monitors_the_navigation_lists_as_menu_entries", async () => {
  const { directory, resources } = await app(MIXED, MIXED_NAMES);

  const review = await reviewNavigation(directory, resources);

  expect(review?.file).toBe("src/app/display.ts");
  expect(review?.problems.join("\n")).toContain('"invites" belongs inside "trips"');
  expect(review?.problems.join("\n")).toContain('"cars" is a monitor');
});

it("should_rewrite_the_navigation_from_roles_keeping_the_owner_groups", async () => {
  const { directory, resources } = await app(MIXED, MIXED_NAMES);

  const review = await reviewNavigation(directory, resources);

  expect(review?.fixes.rewrite).toContain('{ label: "People", items: ["users", "trips"] }');
  expect(review?.fixes.rewrite).not.toContain('"Data"');
  expect(review?.fixes.rewrite).not.toContain('"invites"');
  expect(review?.fixes.rewrite).toContain('icons: { users: "people" }');
});

it("should_drop_the_navigation_so_the_menu_follows_the_roles", async () => {
  const { directory, resources } = await app(MIXED, MIXED_NAMES);

  const review = await reviewNavigation(directory, resources);

  expect(review?.fixes.drop).not.toContain("navigation");
  expect(review?.fixes.drop).toContain('icons: { users: "people" }');
});

it("should_offer_only_the_drop_when_the_rewritten_menu_still_breaks_the_budget", async () => {
  const { directory, resources } = await app(
    `export const display = { navigation: [{ label: "Work", items: ${JSON.stringify(WORK)} }] };\n`,
    WORK,
    {},
  );

  const review = await reviewNavigation(directory, resources);

  expect(review?.problems.join("\n")).toContain('The "Work" group has 8 entries');
  expect(review?.fixes.rewrite).toBeUndefined();
  expect(review?.fixes.drop).not.toContain("navigation");
});

it("should_count_every_group_as_a_top_level_entry_of_the_menu", async () => {
  const groups = WORK.map((name) => ({ label: name, items: [name] }));
  const { directory, resources } = await app(
    `export const display = { navigation: ${JSON.stringify([...groups, { label: "Trips", items: ["trips"] }, { label: "Users", items: ["users"] }])} };\n`,
    [...WORK, "trips", "users"],
    {},
  );

  const review = await reviewNavigation(directory, resources);

  expect(review?.problems.join("\n")).toContain("The menu has 10 top-level entries");
});

it("should_find_nothing_to_fix_when_the_navigation_keeps_the_role_rules", async () => {
  const { directory, resources } = await app(
    'export const display = { navigation: [{ label: "People", items: ["users", "trips"] }] };\n',
    MIXED_NAMES,
  );

  const review = await reviewNavigation(directory, resources);

  expect(review?.problems).toEqual([]);
  expect(review?.fixes).toEqual({});
});

it("should_leave_a_navigation_built_at_runtime_alone", async () => {
  const { directory, resources } = await app(
    'const groups = [{ label: "People", items: ["invites"] }];\nexport const display = { navigation: groups };\n',
    MIXED_NAMES,
  );

  expect(await reviewNavigation(directory, resources)).toBeUndefined();
});

it("should_write_the_rewrite_without_asking_when_the_choice_is_given", async () => {
  const { directory, path, resources } = await app(MIXED, MIXED_NAMES);
  const review = await reviewNavigation(directory, resources);
  const logs: string[] = [];

  const choice = await settleNavigation(review!, {
    choice: "rewrite",
    log: (line) => logs.push(line),
  });

  expect(choice).toBe("rewrite");
  expect(await readFile(path, "utf8")).toBe(review?.fixes.rewrite);
  expect(logs.join("\n")).toContain('-    { label: "Data"');
});

it("should_keep_the_navigation_and_name_the_flag_when_no_one_can_answer", async () => {
  const { directory, path, resources } = await app(MIXED, MIXED_NAMES);
  const review = await reviewNavigation(directory, resources);
  const logs: string[] = [];

  const choice = await settleNavigation(review!, { log: (line) => logs.push(line) });

  expect(choice).toBe("keep");
  expect(await readFile(path, "utf8")).toBe(MIXED);
  expect(logs.join("\n")).toContain("--navigation rewrite");
});

it("should_ask_which_fix_to_apply_and_write_the_answer", async () => {
  const { directory, path, resources } = await app(MIXED, MIXED_NAMES);
  const review = await reviewNavigation(directory, resources);
  const prompt = prompter("drop");

  const choice = await settleNavigation(review!, { prompt, log: () => {} });

  expect(choice).toBe("drop");
  expect(prompt.asked).toHaveLength(1);
  expect(await readFile(path, "utf8")).toBe(review?.fixes.drop);
});

it("should_show_the_diff_and_change_nothing_on_a_dry_run", async () => {
  const { directory, path, resources } = await app(MIXED, MIXED_NAMES);
  const review = await reviewNavigation(directory, resources);
  const logs: string[] = [];

  const choice = await settleNavigation(review!, {
    choice: "drop",
    dryRun: true,
    log: (line) => logs.push(line),
  });

  expect(choice).toBe("keep");
  expect(await readFile(path, "utf8")).toBe(MIXED);
  expect(logs.join("\n")).toContain("-  navigation: [");
});

it("should_keep_the_navigation_when_the_rewrite_cannot_fit_the_budget", async () => {
  const { directory, path, resources } = await app(
    `export const display = { navigation: [{ label: "Work", items: ${JSON.stringify(WORK)} }] };\n`,
    WORK,
    {},
  );
  const review = await reviewNavigation(directory, resources);
  const logs: string[] = [];

  const choice = await settleNavigation(review!, {
    choice: "rewrite",
    log: (line) => logs.push(line),
  });

  expect(choice).toBe("keep");
  expect(await readFile(path, "utf8")).toContain('label: "Work"');
  expect(logs.join("\n")).toContain("--navigation drop");
});

const THINNED = `export const display = {
  navigation: [
    { label: "People", items: ["users", "trips", "invites"] },
    { label: "Ops", items: ["orders", "cars", "prices", "rates"] },
  ],
};
`;

it("should_rewrite_every_group_that_loses_entries_when_no_group_empties", async () => {
  const { directory, resources } = await app(THINNED, [...MIXED_NAMES, "orders"]);

  const review = await reviewNavigation(directory, resources);

  expect(review?.fixes.rewrite).toContain('{ label: "People", items: ["users", "trips"] }');
  expect(review?.fixes.rewrite).toContain('{ label: "Ops", items: ["orders"] }');
});

it("should_say_nothing_changed_when_the_chosen_fix_equals_the_file", async () => {
  const { directory, path, resources } = await app(MIXED, MIXED_NAMES);
  const review = await reviewNavigation(directory, resources);
  const logs: string[] = [];
  const written: string[] = [];

  const choice = await settleNavigation(
    { ...review!, fixes: { ...review!.fixes, rewrite: MIXED } },
    {
      choice: "rewrite",
      log: (line) => logs.push(line),
      writer: async (file) => {
        written.push(String(file));
      },
    },
  );

  expect(choice).toBe("keep");
  expect(written).toEqual([]);
  expect(await readFile(path, "utf8")).toBe(MIXED);
  expect(logs.join("\n")).toContain("nothing to change");
  expect(logs.join("\n")).not.toContain("Updated");
});
