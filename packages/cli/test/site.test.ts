import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import Color from "colorjs.io";
import { checkThemeCss, updateThemeCss } from "@admigo/ui/theme";
import type { ThemeChoice } from "@admigo/ui/theme";
import { afterEach, describe, expect, it } from "vitest";
import { findSiteSource, matchSite } from "../src/theme/site.js";
import type { SiteMatch } from "../src/theme/site.js";

const SITES = fileURLToPath(new URL("fixtures/sites/", import.meta.url));
const HUE_TOLERANCE = 12;
const TEAL = 205;
const YELLOW = 90;
const VIOLET = 285;
const BLUE = 260;
const VERMILION = 35;
const PURPLE = 293;
const BRAND_RADIUS = 12;
const SHADCN_RADIUS = 8;
const PLAIN_RADIUS = 4;
const WORKSPACE_RADIUS = 8;
const TAILWIND_RADIUS = 10;
const FIRA = "https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;500;600&display=swap";
const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

function site(name: string): string {
  return join(SITES, name);
}

function matched(match: SiteMatch): Extract<SiteMatch, { kind: "matched" }> {
  if (match.kind !== "matched") throw new Error(`Expected a match: ${match.reason}`);
  return match;
}

function hue(color: string): number {
  return new Color(color).to("oklch").coords[2] ?? 0;
}

function lightness(color: string): number {
  return new Color(color).to("oklch").coords[0] ?? 0;
}

function hueDistance(color: string, target: number): number {
  const distance = Math.abs(hue(color) - target) % 360;
  return Math.min(distance, 360 - distance);
}

function tintHue(choice: ThemeChoice): number | undefined {
  return typeof choice.neutral === "string" ? undefined : choice.neutral.hue;
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

async function serve(root: string): Promise<{ url: string; requests: string[] }> {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(`${request.method ?? ""} ${request.url ?? ""} ${request.headers.cookie ?? ""}`);
    const path = normalize(join(root, (request.url ?? "/").split("?")[0] ?? "/"));
    const file = path.endsWith("/") ? join(path, "index.html") : path;
    readFile(file).then(
      (body) => {
        response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" });
        response.end(body);
      },
      () => {
        response.writeHead(404);
        response.end();
      },
    );
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("No port");
  return { url: `http://127.0.0.1:${String(address.port)}/`, requests };
}

describe("match a local site", () => {
  it("should_take_the_teal_accent_tinted_neutrals_and_inter_when_site_is_tailwind_v4", async () => {
    const match = matched(await matchSite(site("laravel-blade")));

    expect(hueDistance(match.choice.accent, TEAL)).toBeLessThan(HUE_TOLERANCE);
    expect(match.choice.accentDark).toBeDefined();
    expect(hueDistance(match.choice.accentDark ?? "", TEAL)).toBeLessThan(HUE_TOLERANCE);
    expect(tintHue(match.choice)).toBeDefined();
    expect(match.choice.sans).toBe("inter");
    expect(match.choice.mono).toBe("jetbrains-mono");
    expect(match.choice.source).toContain("resources/css/app.css");
  });

  it("should_tint_the_active_navigation_item_when_the_site_marks_it_with_the_accent", async () => {
    const tinted = matched(await matchSite(site("laravel-blade")));
    const plain = matched(await matchSite(site("next-shadcn")));

    expect(tinted.choice.navActive).toBe("accent");
    expect(tinted.choice.source).toContain("accent navigation");
    expect(plain.choice.navActive).toBeUndefined();
  });

  it("should_darken_a_yellow_brand_for_text_and_keep_its_hue_when_light_accent_is_unreadable", async () => {
    const match = matched(await matchSite(site("next-brand")));

    expect(hueDistance(match.choice.accent, YELLOW)).toBeLessThan(HUE_TOLERANCE);
    expect(lightness(match.choice.accent)).toBeLessThan(lightness("#ffd43b"));
    expect(tintHue(match.choice)).toBeGreaterThan(VIOLET - HUE_TOLERANCE);
    expect(match.choice.radius).toBe(BRAND_RADIUS);
    expect(match.choice.sans).toBe("inter");
    expect(match.brand.name).toBe("Northwind Lamps");
  });

  it("should_resolve_tailwind_palette_references_when_shadcn_tokens_point_at_them", async () => {
    const match = matched(await matchSite(site("next-shadcn")));

    expect(hueDistance(match.choice.accent, BLUE)).toBeLessThan(HUE_TOLERANCE);
    expect(match.choice.accentDark).toBeDefined();
    expect(match.choice.radius).toBe(SHADCN_RADIUS);
    expect(match.choice.sans).toBe("inter");
    expect(match.choice.mono).toBe("geist-mono");
  });

  it("should_take_the_google_font_and_the_logo_when_site_is_plain_css", async () => {
    const match = matched(await matchSite(site("plain")));

    expect(hueDistance(match.choice.accent, VERMILION)).toBeLessThan(HUE_TOLERANCE);
    expect(match.choice.sans).toEqual({ family: "Fira Sans", stylesheet: FIRA });
    expect(match.choice.radius).toBe(PLAIN_RADIUS);
    expect(match.brand.name).toBe("Northwind Tea");
    expect(match.brand.logo).toBe("/brand/mark.svg");
    expect(match.files.get("public/brand/mark.svg")).toContain("<svg");
  });

  it("should_inline_the_font_files_when_the_site_hosts_its_own_font", async () => {
    const match = matched(await matchSite(site("self-hosted")));

    const stylesheet = match.files.get("src/app/fonts/brandon-text.css") ?? "";

    expect(match.choice.sans).toEqual({
      family: "Brandon Text",
      stylesheet: "./fonts/brandon-text.css",
    });
    expect(stylesheet).toMatch(
      /src: url\("data:font\/woff2;base64,[A-Za-z0-9+/=]+"\) format\("woff2"\);/,
    );
    expect(stylesheet).toContain("font-weight: 400 700;");
  });

  it("should_prefer_the_favicon_tile_when_the_logo_has_scheme_variants", async () => {
    const match = matched(await matchSite(site("icons")));

    expect(match.brand.logo).toBe("/brand/favicon.svg");
    expect(match.choice.source).not.toMatch(/\bname\b/);
  });

  it("should_read_the_config_statically_when_site_uses_tailwind_v3", async () => {
    const match = matched(await matchSite(site("tailwind-v3")));

    expect(hueDistance(match.choice.accent, PURPLE)).toBeLessThan(HUE_TOLERANCE);
    expect(match.choice.sans).toBe("manrope");
    expect(match.choice.radius).toBe(TAILWIND_RADIUS);
    expect(match.choice.source).toContain("tailwind.config.js");
  });

  it.each(["laravel-blade", "next-brand", "next-shadcn", "plain", "tailwind-v3", "self-hosted"])(
    "should_pass_contrast_in_light_and_dark_when_the_match_is_written (%s)",
    async (name) => {
      const match = matched(await matchSite(site(name)));

      const issues = checkThemeCss(updateThemeCss(undefined, match.choice));

      expect(issues).toEqual([]);
    },
  );

  it("should_follow_css_imports_into_installed_workspace_packages", async () => {
    const repo = await realpath(await mkdtemp(join(tmpdir(), "admigo-site-")));
    try {
      await cp(site("workspace-theme"), repo, { recursive: true });
      await mkdir(join(repo, "node_modules/@fixture"), { recursive: true });
      for (const name of ["brand", "type"])
        await symlink(join(repo, "packages", name), join(repo, "node_modules/@fixture", name));

      const match = matched(await matchSite(join(repo, "apps/admin")));

      expect(hueDistance(match.choice.accent, VERMILION)).toBeLessThan(HUE_TOLERANCE);
      expect(match.choice.radius).toBe(WORKSPACE_RADIUS);
      expect(match.choice.sans).toEqual({
        family: "Brand Sans",
        stylesheet: "./fonts/brand-sans.css",
      });
      expect(match.files.get("src/app/fonts/brand-sans.css")).toMatch(
        /src: url\("data:font\/woff2;base64,[A-Za-z0-9+/=]+"\) format\("woff2"\);/,
      );
      expect(match.choice.source).toContain("packages/brand/src/theme.css");
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });

  it.each([
    [
      "a relative import",
      (outside: string) => `@import "${outside}";`.replace(/"\/.*\/outside\//, '"../../outside/'),
    ],
    ["an absolute import", (outside: string) => `@import "${outside}";`],
    ["a symlinked sheet", () => `@import "./linked.css";`],
  ])("should_not_read_a_sheet_outside_the_site_through_%s", async (_, entry) => {
    const repo = await realpath(await mkdtemp(join(tmpdir(), "admigo-site-")));
    try {
      const outside = join(repo, "outside/brand.css");
      await mkdir(join(repo, "outside"), { recursive: true });
      await mkdir(join(repo, "site/src"), { recursive: true });
      await writeFile(outside, ":root { --primary: #d9480f; --radius: 0.5rem; }\n");
      await symlink(outside, join(repo, "site/src/linked.css"));
      await writeFile(join(repo, "site/package.json"), "{}");
      await writeFile(
        join(repo, "site/src/index.css"),
        `${entry(outside)}\n:root { --gap: 1px; }\n`,
      );

      const match = await matchSite(join(repo, "site"));

      expect(match.kind).toBe("fallback");
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });

  it.each([
    ["inside the site", "site/node_modules/brand", "matched"],
    ["above the site", "node_modules/brand", "fallback"],
  ])("should_read_a_package_import_only_from_a_node_modules_%s", async (_, folder, kind) => {
    const repo = await realpath(await mkdtemp(join(tmpdir(), "admigo-site-")));
    try {
      await mkdir(join(repo, folder), { recursive: true });
      await mkdir(join(repo, "site/src"), { recursive: true });
      await writeFile(
        join(repo, folder, "package.json"),
        JSON.stringify({ name: "brand", exports: { "./theme.css": "./theme.css" } }),
      );
      await writeFile(join(repo, folder, "theme.css"), ":root { --primary: #d9480f; }\n");
      await writeFile(join(repo, "site/package.json"), "{}");
      await writeFile(
        join(repo, "site/src/index.css"),
        '@import "brand/theme.css";\n:root { --gap: 1px; }\n',
      );

      const match = await matchSite(join(repo, "site"));

      expect(match.kind).toBe(kind);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });

  it("should_fall_back_with_a_reason_when_site_has_no_brand_tokens", async () => {
    const match = await matchSite(site("bare"));

    expect(match.kind).toBe("fallback");
    expect(match.kind === "fallback" && match.reason).toMatch(/no brand color/i);
  });

  it("should_fall_back_when_the_path_does_not_exist", async () => {
    const match = await matchSite(site("missing"));

    expect(match.kind).toBe("fallback");
  });

  it("should_find_the_style_source_when_a_project_has_one", async () => {
    expect(await findSiteSource(site("laravel-blade"))).toBe(site("laravel-blade"));
    expect(await findSiteSource(site("bare"))).toBeUndefined();
  });
});

describe("match a site by url", () => {
  it("should_refuse_a_private_address_when_consent_is_missing", async () => {
    const { url, requests } = await serve(site("plain"));

    await expect(matchSite(url)).rejects.toThrow(/private network/i);
    expect(requests).toEqual([]);
  });

  it("should_read_public_files_without_credentials_when_consent_is_given", async () => {
    const { url, requests } = await serve(site("plain"));

    const match = matched(await matchSite(url, { allowPrivate: true }));

    expect(hueDistance(match.choice.accent, VERMILION)).toBeLessThan(HUE_TOLERANCE);
    expect(match.brand.name).toBe("Northwind Tea");
    expect(match.choice.source).toContain(url);
    expect(requests.every((line) => line.startsWith("GET ") && line.endsWith(" "))).toBe(true);
  });

  it.each(["file:///etc/passwd", "ftp://example.com/", "https://user:secret@example.com/"])(
    "should_reject_the_url_when_it_is_not_plain_http (%s)",
    async (url) => {
      await expect(matchSite(url)).rejects.toThrow();
    },
  );
});
