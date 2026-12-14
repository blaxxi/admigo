import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, product } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const PIXEL =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'/>";
const IMAGES = [
  { id: 2, url: `${PIXEL}#second`, width: 8, height: 8, position: 1 },
  { id: 1, url: `${PIXEL}#first`, width: 8, height: 8, position: 0 },
  { id: 3, url: `${PIXEL}#third`, width: 8, height: 8, position: 2 },
];
const THUMB_PX = 32;

function imagesCell(images: unknown) {
  const admin = createTestAdmin();
  const def = admin.resource("products").def;
  const field = def.fields.find((candidate) => candidate.name === "images");
  if (field === undefined) throw new Error("products has no images field");
  return { admin, ui: <Cell def={def} field={field} record={product(1, { images })} /> };
}

describe("gallery cell", () => {
  it("should_show_the_first_image_as_a_32px_thumbnail_and_count_the_rest", async () => {
    const { admin, ui } = imagesCell(IMAGES);

    const screen = await renderWithProviders(ui, { admin });

    const thumb = screen.getByRole("button", { name: "Open image 1 of 3" });
    await expect.element(thumb).toBeVisible();
    expect(thumb.element().parentElement?.querySelector("img")?.getAttribute("src")).toBe(
      `${PIXEL}#first`,
    );
    expect(thumb.element().getBoundingClientRect().width).toBe(THUMB_PX);
    await expect.element(screen.getByText("+2")).toBeInTheDocument();
  });

  it("should_open_the_viewer_on_the_first_image_when_the_thumbnail_is_clicked", async () => {
    const { admin, ui } = imagesCell(IMAGES);
    const screen = await renderWithProviders(ui, { admin });

    await screen.getByRole("button", { name: "Open image 1 of 3" }).click();

    await expect.element(screen.getByRole("button", { name: "Close viewer" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Next image" })).toBeVisible();
  });

  it("should_stay_blank_with_a_spoken_label_when_there_are_no_images", async () => {
    const { admin, ui } = imagesCell([]);

    const screen = await renderWithProviders(ui, { admin });

    await expect.element(screen.getByText("Empty")).toBeInTheDocument();
  });
});
