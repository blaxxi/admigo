import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { RecordMark, useRecordFace } from "../../../src/entities/resource";
import { EntityMark } from "../../../src";
import type { FaviconProvider, Settings } from "../../../src/shared/config";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const KEY = { id: 1, name: "Wizz Air", prefix: "lk_live" };

function Mark({ resource }: { readonly resource: string }): ReactElement {
  const admin = createTestAdmin();
  const face = useRecordFace()(admin.resource(resource).def, KEY);
  return (
    <span data-testid="mark">
      <RecordMark face={face} />
    </span>
  );
}

async function marked(settings: Partial<Settings> = {}): Promise<HTMLElement> {
  const screen = await renderWithProviders(<Mark resource="api-keys" />, {
    admin: createTestAdmin(),
    settings,
  });
  await expect.element(screen.getByTestId("mark")).toBeInTheDocument();
  return screen.getByTestId("mark").element() as HTMLElement;
}

describe("record marks", () => {
  it("should_draw_a_monogram_tile_when_a_named_thing_has_no_picture", async () => {
    const mark = await marked();

    expect(mark.querySelector('[data-shape="thing"]')?.textContent).toBe("W");
    expect(mark.querySelector('[data-slot="hue-dot"]')).toBeNull();
  });

  it("should_draw_the_site_icon_when_the_face_names_a_site_and_favicons_are_on", async () => {
    const asked: string[] = [];
    const favicons: FaviconProvider = (domain) => {
      asked.push(domain);
      return PIXEL;
    };
    const mark = await marked({
      favicons,
      records: { "api-keys": { face: { site: () => "wizzair.com" } } },
    });

    await expect.poll(() => mark.querySelector("img")?.getAttribute("src")).toBe(PIXEL);
    expect(asked).toEqual(["wizzair.com"]);
  });

  it("should_keep_the_monogram_when_favicons_are_off", async () => {
    const mark = await marked({ records: { "api-keys": { face: { site: () => "wizzair.com" } } } });

    expect(mark.querySelector("img")).toBeNull();
    expect(mark.querySelector('[data-shape="thing"]')?.textContent).toBe("W");
  });
});

describe("EntityMark in a user page", () => {
  it("should_show_the_same_mark_as_the_tables_when_a_custom_page_places_it", async () => {
    const admin = createTestAdmin();
    const screen = await renderWithProviders(
      <ul>
        <li data-testid="row">
          <EntityMark resource="api-keys" record={KEY} size={24} />
          Wizz Air
        </li>
      </ul>,
      { admin },
    );

    await expect.element(screen.getByTestId("row")).toBeInTheDocument();
    const mark = screen.getByTestId("row").element().querySelector('[data-slot="entity-mark"]');
    expect(mark?.querySelector('[data-shape="thing"]')?.textContent).toBe("W");
  });
});
