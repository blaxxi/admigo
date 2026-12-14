import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { init } from "../src/commands/init.js";
import { probe } from "../src/commands/probe.js";
import { doctor } from "../src/commands/doctor.js";
import { conform } from "../src/commands/conform.js";
import { project, quiet } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());

it.each(["probe", "doctor", "conform"])(
  "should_reuse_user_classification_when_running_%s",
  async (command) => {
    const cwd = await project();
    const result = await init(
      {
        cwd,
        source: "manual",
        baseUrl: "https://staging.example.test",
        environment: "staging",
        install: false,
      },
      {
        ...quiet,
        prompt: {
          text: async (_, value) => value,
          select: async (_, choices, initial) => initial ?? choices[0]!.value,
          confirm: async () => true,
          note: () => {},
        },
      },
    );
    vi.stubGlobal("fetch", async () => new Response('[{"id":1}]'));
    if (command === "probe")
      await expect(
        probe("https://staging.example.test/users", { cwd, allowRead: true, yes: true }, quiet),
      ).resolves.toHaveProperty("resources.length", 1);
    if (command === "doctor")
      await expect(
        doctor({ cwd, dir: result.directory, allowRead: true }, quiet),
      ).resolves.toHaveProperty("lines", expect.any(Array));
    if (command === "conform") {
      await writeFile(join(cwd, "contract.ts"), "export const fixtures = [];\n");
      await expect(
        conform(
          "https://staging.example.test",
          { cwd, dir: result.directory, fixture: "contract.ts", allowRead: true },
          quiet,
        ),
      ).rejects.toHaveProperty("code", "invalid_fixture");
    }
  },
);

it("should_revoke_saved_exception_when_refresh_classifies_production", async () => {
  const cwd = await project();
  const app = await init(
    {
      cwd,
      source: "manual",
      baseUrl: "https://api.example.test",
      environment: "staging",
      install: false,
    },
    {
      ...quiet,
      prompt: {
        text: async (_, value) => value,
        select: async (_, choices, initial) => initial ?? choices[0]!.value,
        confirm: async () => true,
        note: () => {},
      },
    },
  );
  const refreshed = await init(
    {
      cwd,
      dir: app.directory,
      refresh: true,
      yes: true,
      environment: "production",
      install: false,
    },
    quiet,
  );
  expect(refreshed.state).not.toHaveProperty("nonProductionOrigin");
  const changed = await init(
    {
      cwd,
      dir: app.directory,
      refresh: true,
      yes: true,
      answers: { environment: "staging" },
      install: false,
    },
    quiet,
  );
  expect(changed.state).not.toHaveProperty("nonProductionOrigin");
});
