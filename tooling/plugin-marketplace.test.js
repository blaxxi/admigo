import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const [marketplacePath] = globSync(".*/marketplace.json", { cwd: root });
const manifestDirectory = marketplacePath && dirname(marketplacePath);
const marketplace = marketplacePath && readJson(marketplacePath);
const plugins = marketplace?.plugins ?? [];
const pluginManifest = (plugin) => readJson(join(plugin.source, manifestDirectory, "plugin.json"));
const skillNames = (plugin) => readdirSync(join(root, plugin.source, "skills"));

it("should_publish_one_marketplace_named_after_the_product", () => {
  expect(marketplace).toMatchObject({ name: "admigo", owner: { name: "blaxxi" } });
  expect(plugins.map((plugin) => plugin.name)).toEqual(["admigo"]);
});

it.each(plugins)("should_resolve_the_skills_of_plugin_$name_from_its_source", (plugin) => {
  expect(plugin.source).toMatch(/^\.\/[^.]/);
  expect(skillNames(plugin).sort()).toEqual(["admigo", "admigo-customize"]);
  for (const skill of skillNames(plugin))
    expect(existsSync(join(root, plugin.source, "skills", skill, "SKILL.md")), skill).toBe(true);
});

it.each(plugins)("should_name_plugin_$name_as_its_marketplace_entry", (plugin) => {
  expect(pluginManifest(plugin).name).toBe(plugin.name);
});

it.each(plugins)("should_ship_only_skills_in_plugin_$name", (plugin) => {
  const manifest = pluginManifest(plugin);

  expect(manifest).not.toHaveProperty("mcpServers");
  expect(existsSync(join(root, plugin.source, ".mcp.json"))).toBe(false);
});

it.each(plugins)("should_keep_the_plugin_manifest_out_of_the_$name_package", (plugin) => {
  const { files } = readJson(join(plugin.source, "package.json"));

  expect(files).not.toContain(manifestDirectory);
});
