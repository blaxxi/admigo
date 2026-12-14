import { mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse as parseToml } from "smol-toml";
import { parse as parseJson } from "jsonc-parser";
import { afterEach, expect, it, vi } from "vitest";
import { clients, installMcp, installSkill } from "../src/commands/integrations.js";
import { project, quiet } from "./helpers.js";

it.each([
  [clients[0], ".mcp.json", "mcpServers"],
  ["cursor", ".cursor/mcp.json", "mcpServers"],
  ["vscode", ".vscode/mcp.json", "servers"],
  ["windsurf", ".codeium/windsurf/mcp_config.json", "mcpServers"],
] as const)("should_preserve_other_servers_when_installing_%s", async (client, file, key) => {
  const cwd = await realpath(await project());
  const path = join(cwd, file);
  await mkdir(dirname(path), { recursive: true });
  const before = `{\n  "${key}": { "other": { "command": "keep", "env": { "KEY": "keep-value" } } },\n  "inputs": [],\n}\n`;
  await writeFile(path, before);
  const result = await installMcp({ cwd, client, config: path, dryRun: true }, quiet);
  expect(result.diff).toContain("admigo-mcp");
  expect(await readFile(path, "utf8")).toBe(before);
  await installMcp({ cwd, client, config: path }, quiet);
  const after = await readFile(path, "utf8");
  const parsed = parseJson(after);
  expect(parsed[key].other).toEqual({ command: "keep", env: { KEY: "keep-value" } });
  expect(parsed.inputs).toEqual([]);
  const installed = Object.entries(parsed[key]).find(([name]) =>
    name.startsWith("admigo"),
  )?.[1] as { args: string[]; env: Record<string, string> };
  expect(installed.env.npm_config_offline).toBe("true");
  if (client !== "windsurf") expect(after).not.toContain(cwd);
  await installMcp({ cwd, client, config: path }, quiet);
  expect(await readFile(path, "utf8")).toBe(after);
});

it("should_preserve_settings_when_installing_toml_config", async () => {
  const cwd = await realpath(await project());
  const path = join(cwd, "config.toml");
  await writeFile(path, 'model = "chosen"\n[mcp_servers.other]\ncommand = "keep"\n');
  await installMcp({ cwd, client: clients[3], config: path }, quiet);
  const parsed = parseToml(await readFile(path, "utf8"));
  expect(parsed.model).toBe("chosen");
  expect(parsed.mcp_servers).toHaveProperty("other.command", "keep");
  expect(
    Object.keys(parsed.mcp_servers as object).filter((name) => name.startsWith("admigo-")),
  ).toHaveLength(1);
});

it.each([".ts", ".js", ".mjs", ".yaml", ".txt"])(
  "should_reject_config_when_extension_is_%s",
  async (extension) => {
    const cwd = await realpath(await project());
    const path = join(cwd, `mcp${extension}`);
    await writeFile(path, "{}");
    await expect(installMcp({ cwd, client: clients[0], config: path }, quiet)).rejects.toThrow(
      /format|extension/i,
    );
    expect(await readFile(path, "utf8")).toBe("{}");
  },
);

it.each(['{"mcpServers":', '{"mcpServers":[]}', '{"mcpServers":{"admigo":"invalid"}}'])(
  "should_refuse_writes_when_config_is_malformed_%s",
  async (before) => {
    const cwd = await realpath(await project());
    const path = join(cwd, ".mcp.json");
    await writeFile(path, before);
    await expect(installMcp({ cwd, client: clients[0] }, quiet)).rejects.toThrow();
    expect(await readFile(path, "utf8")).toBe(before);
  },
);

it("should_preserve_target_when_config_is_a_symlink", async () => {
  const cwd = await realpath(await project());
  const target = join(cwd, "keep.json");
  await writeFile(target, "{}");
  await symlink(target, join(cwd, ".mcp.json"));
  await expect(installMcp({ cwd, client: clients[0] }, quiet)).rejects.toThrow(/symbolic/i);
  expect(await readFile(target, "utf8")).toBe("{}");
});

it("should_preserve_customizations_when_reinstalling_skill", async () => {
  const cwd = await realpath(await project());
  const planned = await installSkill({ cwd, dryRun: true }, quiet);
  await expect(readFile(join(planned.directory, "SKILL.md"))).rejects.toThrow();
  const result = await installSkill({ cwd }, quiet);
  expect(await readFile(join(result.directory, "SKILL.md"), "utf8")).toContain("name: admigo");
  expect(await readFile(join(result.directory, "references/install.md"), "utf8")).toContain(
    "conform",
  );
  await installSkill({ cwd }, quiet);
  await writeFile(join(result.directory, "SKILL.md"), "custom instructions");
  await expect(installSkill({ cwd }, quiet)).rejects.toThrow(/customized/i);
  expect(await readFile(join(result.directory, "SKILL.md"), "utf8")).toBe("custom instructions");
});

it("should_preserve_permissions_when_config_exists", async () => {
  const { chmod, stat } = await import("node:fs/promises");
  const cwd = await realpath(await project());
  const path = join(cwd, ".mcp.json");
  await writeFile(path, "{}");
  await chmod(path, 0o600);
  await installMcp({ cwd, client: clients[0] }, quiet);
  expect((await stat(path)).mode & 0o777).toBe(0o600);
});

it.each([
  [".json", '{"mcpServers":{"admigo":{"url":"https://example.test/mcp"}}}'],
  [".toml", '[mcpServers.admigo]\nurl = "https://example.test/mcp"\n'],
])("should_preserve_remote_entry_when_config_uses_%s", async (extension, before) => {
  const cwd = await realpath(await project());
  const path = join(cwd, `mcp.config${extension}`);
  await writeFile(path, before!);
  await expect(installMcp({ cwd, client: "cursor", config: path }, quiet)).rejects.toThrow(
    /remote/,
  );
  expect(await readFile(path, "utf8")).toBe(before);
});

afterEach(() => vi.unstubAllEnvs());

it.each(["claude-code", "cursor", "vscode"] as const)(
  "should_write_portable_paths_when_client_is_%s",
  async (client) => {
    const cwd = await realpath(await project());
    const result = await installMcp({ cwd, client }, quiet);
    const text = await readFile(result.path, "utf8");
    expect(text).not.toContain(cwd);
    expect(text).not.toContain(process.env.HOME);
  },
);

it.each([
  ["cursor", ".cursor/mcp.json", "mcpServers"],
  ["vscode", ".vscode/mcp.json", "servers"],
] as const)("should_anchor_project_root_when_client_is_%s", async (client, file, key) => {
  const cwd = await realpath(await project());
  await installMcp({ cwd, client }, quiet);
  const { args } = parseJson(await readFile(join(cwd, file), "utf8"))[key].admigo;
  expect(args).toContain("${workspaceFolder}");
  expect(args).not.toContain(".");
});

it.each([
  ["windsurf", ".codeium/windsurf/mcp_config.json"],
  ["codex", ".codex/config.toml"],
] as const)("should_keep_each_project_when_global_%s_is_installed_twice", async (client, file) => {
  const home = await realpath(await project());
  vi.stubEnv("HOME", home);
  const first = await realpath(await project());
  const second = await realpath(await project());
  const servers = async (path: string) => {
    const text = await readFile(path, "utf8");
    const parsed = file.endsWith(".toml") ? parseToml(text) : parseJson(text);
    return (parsed.mcp_servers ?? parsed.mcpServers) as Record<string, { args: string[] }>;
  };
  const a = await installMcp({ cwd: first, client }, quiet);
  const before = await servers(a.path);
  await installMcp({ cwd: second, client }, quiet);
  expect(a.path).toBe(join(home, file));
  const after = await servers(a.path);
  expect(Object.keys(after)).toHaveLength(2);
  expect(after).toMatchObject(before);
  expect(Object.values(after).map((server) => server.args)).toEqual(
    expect.arrayContaining([expect.arrayContaining([first]), expect.arrayContaining([second])]),
  );
});

it.each(["windsurf", "codex"] as const)(
  "should_ignore_global_%s_when_detecting_project_configuration",
  async (client) => {
    const home = await realpath(await project());
    vi.stubEnv("HOME", home);
    const cwd = await realpath(await project());
    await installMcp({ cwd, client }, quiet);
    await installMcp({ cwd, client: "cursor" }, quiet);
    expect(await installMcp({ cwd }, quiet)).toHaveProperty("path", join(cwd, ".cursor/mcp.json"));
  },
);

it("should_keep_toml_comments_when_installing", async () => {
  const cwd = await realpath(await project());
  const path = join(cwd, "config.toml");
  const before =
    '# Keep this note\nmodel = "chosen" # inline note\n\n[mcp_servers.other]\ncommand = "keep"\n';
  await writeFile(path, before);
  const messages: string[] = [];

  await installMcp(
    { cwd, client: clients[3], config: path },
    { log: (text) => messages.push(text) },
  );

  const after = await readFile(path, "utf8");
  expect(after).toContain("# Keep this note\n");
  expect(after).toContain('model = "chosen" # inline note\n');
  expect(messages.join("\n")).not.toContain("comments will be removed");
  expect(parseToml(after).mcp_servers).toHaveProperty("other.command", "keep");
});

it.each(
  clients.map(
    (client, index) =>
      [
        client,
        [
          ".claude/skills",
          ".cursor/skills",
          ".github/skills",
          ".agents/skills",
          ".windsurf/skills",
        ][index],
      ] as const,
  ),
)("should_install_readable_skill_when_client_is_%s", async (client, directory) => {
  const cwd = await realpath(await project());
  const result = await installSkill({ cwd, client }, quiet);
  expect(result.directory).toBe(join(cwd, directory!, "admigo"));
  expect(await readFile(join(result.directory, "SKILL.md"), "utf8")).toContain("name: admigo");
});

it("should_detect_skill_client_when_project_configuration_exists", async () => {
  const cwd = await realpath(await project());
  await installMcp({ cwd, client: clients[0] }, quiet);
  const result = await installSkill({ cwd }, quiet);
  expect(result.directory).toBe(join(cwd, ".claude/skills/admigo"));
});

it("should_install_the_customize_skill_next_to_the_install_skill", async () => {
  const cwd = await realpath(await project());
  const result = await installSkill({ cwd, client: "cursor" }, quiet);
  const customize = join(cwd, ".cursor/skills/admigo-customize");
  expect(result.directory).toBe(join(cwd, ".cursor/skills/admigo"));
  expect(await readFile(join(customize, "SKILL.md"), "utf8")).toContain("name: admigo-customize");
  expect(await readFile(join(customize, "references/theme.md"), "utf8")).toContain(
    "--admigo-accent",
  );
  await installSkill({ cwd, client: "cursor" }, quiet);
  await writeFile(join(customize, "SKILL.md"), "custom instructions");
  await expect(installSkill({ cwd, client: "cursor" }, quiet)).rejects.toThrow(/customized/i);
  expect(await readFile(join(customize, "SKILL.md"), "utf8")).toBe("custom instructions");
});

it("should_install_both_skills_when_a_custom_directory_is_given", async () => {
  const cwd = await realpath(await project());
  const result = await installSkill({ cwd, dir: join(cwd, "guidance/admigo") }, quiet);
  expect(result.directory).toBe(join(cwd, "guidance/admigo"));
  expect(await readFile(join(cwd, "guidance/admigo/SKILL.md"), "utf8")).toContain("name: admigo");
  expect(await readFile(join(cwd, "guidance/admigo-customize/SKILL.md"), "utf8")).toContain(
    "name: admigo-customize",
  );
});

it.each([
  [
    "npm",
    "package-lock.json",
    ["--prefix", "${workspaceFolder}/apps/admin", "admigo-mcp", "--cwd", "${workspaceFolder}"],
  ],
  [
    "pnpm",
    "pnpm-lock.yaml",
    ["--dir", "${workspaceFolder}/apps/admin", "exec", "admigo-mcp", "--cwd", "${workspaceFolder}"],
  ],
] as const)(
  "should_run_the_mcp_server_from_the_admin_app_when_%s_manages_the_repo",
  async (_manager, lock, expected) => {
    const { createApp } = await import("./helpers.js");
    const cwd = await realpath(await project());
    await mkdir(join(cwd, ".git"));
    await writeFile(join(cwd, "package.json"), '{"private":true,"workspaces":["apps/*"]}');
    await writeFile(join(cwd, lock), "");
    await createApp({ cwd, dir: "apps/admin", workspace: "member" });
    await mkdir(join(cwd, ".vscode"));
    await writeFile(join(cwd, ".vscode/mcp.json"), "{}");
    await installMcp({ cwd, client: "vscode" }, quiet);
    const { args } = parseJson(await readFile(join(cwd, ".vscode/mcp.json"), "utf8")).servers
      .admigo;
    expect(args).toEqual(expected);
    expect(await readFile(join(cwd, "package.json"), "utf8")).not.toContain("@admigo");
  },
);

it("should_refresh_untouched_skill_files_and_keep_edited_ones_when_updating", async () => {
  const cwd = await realpath(await project());
  const dir = join(cwd, ".agents/skills/admigo");
  await installSkill({ cwd, dir }, quiet);
  const edited = join(dir, "SKILL.md");
  await writeFile(edited, "my notes\n");
  const stale = join(dir, "references/install.md");
  const manifest = JSON.parse(await readFile(join(dir, ".admigo-skill.json"), "utf8"));
  const { createHash } = await import("node:crypto");
  await writeFile(stale, "older bundled text\n");
  manifest.files["references/install.md"] = createHash("sha256")
    .update("older bundled text\n")
    .digest("hex");
  await writeFile(join(dir, ".admigo-skill.json"), JSON.stringify(manifest));
  const result = await installSkill({ cwd, dir, update: true }, quiet);
  expect(result.skipped).toEqual([edited]);
  expect(await readFile(edited, "utf8")).toBe("my notes\n");
  expect(await readFile(stale, "utf8")).not.toBe("older bundled text\n");
});
