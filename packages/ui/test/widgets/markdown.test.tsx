import { describe, expect, it } from "vitest";
import { Markdown } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TEXT = [
  "## Release notes",
  "",
  "Read the **guide** and the [docs](https://example.com/docs).",
  "",
  "- [x] Shipped",
  "- [ ] Next",
  "",
  "| Plan | Seats |",
  "| --- | --- |",
  "| Team | 5 |",
  "",
  "```ts",
  "const total = 42;",
  "```",
  "",
  '<script>window.hacked = true</script><img src="x" onerror="window.hacked = true">',
  "",
  "[click](javascript:window.hacked=true)",
].join("\n");

function slot(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="markdown"]');
  if (element === null) throw new Error("No markdown.");
  return element;
}

describe("Markdown", () => {
  it("should_render_gfm_headings_links_tasks_tables_and_code", async () => {
    const { screen } = await renderShell("/notes", {
      pages: [{ path: "/notes", element: <Markdown>{TEXT}</Markdown> }],
    });

    await expect.element(screen.getByRole("heading", { name: "Release notes" })).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "docs" }))
      .toHaveAttribute("href", "https://example.com/docs");
    await expect.element(screen.getByRole("table")).toBeVisible();
    await expect.element(screen.getByRole("cell", { name: "Team" })).toBeVisible();
    expect(slot().querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
    expect(slot().querySelector("pre")?.textContent).toContain("const total = 42;");
    expect(slot().querySelector("strong")?.textContent).toBe("guide");
  });

  it("should_link_the_same_schemes_as_the_rest_of_the_admin", async () => {
    const { screen } = await renderShell("/notes", {
      pages: [{ path: "/notes", element: <Markdown>{"[Call us](tel:+15550100)"}</Markdown> }],
    });

    await expect
      .element(screen.getByRole("link", { name: "Call us" }))
      .toHaveAttribute("href", "tel:+15550100");
  });

  it("should_never_run_raw_html_or_script_links", async () => {
    const { screen } = await renderShell("/notes", {
      pages: [{ path: "/notes", element: <Markdown>{TEXT}</Markdown> }],
    });
    await expect.element(screen.getByRole("heading", { name: "Release notes" })).toBeVisible();

    expect(slot().querySelector("script")).toBeNull();
    expect(slot().querySelector("img[onerror]")).toBeNull();
    expect(Reflect.get(window, "hacked")).toBeUndefined();
    const unsafe = [...slot().querySelectorAll("a")].filter((link) =>
      (link.getAttribute("href") ?? "").startsWith("javascript:"),
    );
    expect(unsafe).toHaveLength(0);
  });

  it("should_use_the_design_tokens_for_text", async () => {
    await renderShell("/notes", {
      pages: [{ path: "/notes", element: <Markdown className="mine">{"Plain text"}</Markdown> }],
    });

    await expect.poll(() => slot().textContent).toContain("Plain text");
    expect(slot().classList.contains("mine")).toBe(true);
    const size = Number.parseFloat(getComputedStyle(slot().querySelector("p") ?? slot()).fontSize);
    expect(size).toBeLessThanOrEqual(14);
  });

  it("should_leave_raw_html_out_unless_html_is_asked_for", async () => {
    const source = "Plain and <b>bold</b>";
    const { screen } = await renderShell("/notes", {
      pages: [
        {
          path: "/notes",
          element: (
            <>
              <Markdown className="plain">{source}</Markdown>
              <Markdown className="html" html>
                {`${source}<script>window.hacked = true</script>`}
              </Markdown>
            </>
          ),
        },
      ],
    });
    await expect.element(screen.getByText("bold").last()).toBeVisible();

    expect(document.querySelector(".plain b")).toBeNull();
    expect(document.querySelector(".html b")?.textContent).toBe("bold");
    expect(document.querySelector(".html script")).toBeNull();
    expect(Reflect.get(window, "hacked")).toBeUndefined();
  });

  it("should_be_the_one_renderer_for_markdown_and_html_fields", async () => {
    const rich = await import("../../src/shared/ui/rich");

    expect(Object.keys(rich)).not.toContain("RichText");
  });

  it("should_show_a_remote_image_as_a_link_and_never_load_it", async () => {
    const remote = "https://tracker.invalid/pixel.png?viewer=1";
    const { screen } = await renderShell("/notes", {
      pages: [{ path: "/notes", element: <Markdown>{`Look ![Board setup](${remote})`}</Markdown> }],
    });

    const open = screen.getByRole("link", { name: /Open image/ });
    await expect.element(open).toHaveAttribute("href", remote);
    expect(open.element().getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(slot().textContent).toContain("Board setup");
    expect(slot().textContent).toContain("tracker.invalid");
    expect(slot().querySelector("img")).toBeNull();
    const requested = performance
      .getEntriesByType("resource")
      .some((entry) => entry.name.includes("tracker.invalid"));
    expect(requested).toBe(false);
  });

  it("should_show_same_origin_and_allowed_images_inline", async () => {
    const local = `${window.location.origin}/board.png`;
    const allowed = "https://cdn.example.test/box.png";
    await renderShell("/notes", {
      pages: [
        {
          path: "/notes",
          element: (
            <>
              <Markdown className="local">{`![Board](${local})`}</Markdown>
              <Markdown className="allowed" images={{ allow: ["cdn.example.test"] }}>
                {`![Box](${allowed})`}
              </Markdown>
              <Markdown className="blocked" images="block">
                {`![Box](${allowed})`}
              </Markdown>
            </>
          ),
        },
      ],
    });

    await expect.poll(() => document.querySelector(".local img")?.getAttribute("src")).toBe(local);
    expect(document.querySelector(".allowed img")?.getAttribute("src")).toBe(allowed);
    expect(document.querySelector(".blocked img")).toBeNull();
    expect(document.querySelector(".blocked a")).toBeNull();
    expect(document.querySelector(".blocked")?.textContent).toContain("Box");
  });

  it("should_link_only_web_and_mail_addresses_and_mark_them_nofollow", async () => {
    const { screen } = await renderShell("/notes", {
      pages: [
        {
          path: "/notes",
          element: (
            <Markdown>
              {
                "[site](https://example.com) [mail](mailto:a@example.com) [file](ftp://example.com/x)"
              }
            </Markdown>
          ),
        },
      ],
    });

    await expect
      .element(screen.getByRole("link", { name: "site" }))
      .toHaveAttribute("rel", "noopener noreferrer nofollow");
    await expect.element(screen.getByRole("link", { name: "mail" })).toBeVisible();
    expect(screen.getByRole("link", { name: "file" }).elements()).toHaveLength(0);
    expect(slot().textContent).toContain("file");
  });
});
