import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { controlHeight, heightOf } from "../control-scale";
import { emptyLists, renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const PRODUCT_ID = 7;
const PIXEL =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='8' fill='%23888'/></svg>";
const FIRST = { id: 11, url: `${PIXEL}#a`, width: 8, height: 8, position: 0 };
const SECOND = { id: 12, url: `${PIXEL}#b`, width: 8, height: 8, position: 1 };
const UPLOADED = { id: 13, url: `${PIXEL}#c`, width: 8, height: 8, position: 2 };
const FILE_NAME = "lamp.png";
const FILE_BYTES = 4;
const HALF_SENT = 2;
const HALF_PERCENT = 50;

interface Gallery {
  images: (typeof FIRST)[];
  readonly orders: unknown[];
  readonly removed: string[];
  uploads: number;
  failNext: boolean;
  hold: Promise<void> | undefined;
}

function gallery(): Gallery {
  return {
    images: [FIRST, SECOND],
    orders: [],
    removed: [],
    uploads: 0,
    failNext: false,
    hold: undefined,
  };
}

function handlers(state: Gallery) {
  const base = `${LUMEN_BASE_URL}/products/:id/images`;
  return [
    lumen.record("products", () => product(PRODUCT_ID, { images: state.images })),
    lumen.list("products", [product(PRODUCT_ID, { images: state.images })]),
    lumen.list("categories", []),
    http.put(`${base}/order`, async ({ request }) => {
      state.orders.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${base}/:image`, ({ params }) => {
      state.removed.push(String(params["image"]));
      state.images = state.images.filter((image) => String(image.id) !== params["image"]);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(base, async () => {
      state.uploads += 1;
      await state.hold;
      if (state.failNext) {
        state.failNext = false;
        return HttpResponse.json({ message: "Storage is down" }, { status: 503 });
      }
      state.images = [...state.images, UPLOADED];
      return HttpResponse.json({ data: UPLOADED }, { status: 201 });
    }),
  ];
}

function file(): File {
  return new File([new Uint8Array([137, 80, 78, 71])], FILE_NAME, { type: "image/png" });
}

async function open(state: Gallery) {
  const shell = await renderShell(`/products/${PRODUCT_ID}`, { handlers: handlers(state) });
  await expect.element(shell.screen.getByRole("heading", { name: "Images" })).toBeVisible();
  return shell;
}

function tiles(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="gallery-tile"]')];
}

afterEach(clearToasts);

describe("gallery manager", () => {
  it("should_show_every_image_in_position_order_and_open_the_viewer", async () => {
    const state = gallery();
    state.images = [SECOND, FIRST];
    const { screen } = await open(state);

    expect(tiles().map((tile) => tile.dataset.value)).toEqual(["11", "12"]);
    await screen.getByRole("button", { name: "Open image 2 of 2" }).click();

    await expect.element(screen.getByRole("button", { name: "Close viewer" })).toBeVisible();
  });

  it("should_save_the_new_order_when_an_image_is_moved_with_the_keyboard", async () => {
    const state = gallery();
    const { screen } = await open(state);

    screen.getByRole("button", { name: "Reorder image 1" }).element().focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => document.body.textContent).toContain("Image moved to position 2");
    await userEvent.keyboard(" ");

    await expect.poll(() => state.orders).toEqual([{ ids: [12, 11] }]);
    expect(tiles().map((tile) => tile.dataset.value)).toEqual(["12", "11"]);
  });

  it("should_delete_an_image_only_after_confirmation", async () => {
    const state = gallery();
    const { screen } = await open(state);

    await screen.getByRole("button", { name: "Delete image 1" }).click();
    await expect
      .element(screen.getByRole("alertdialog", { name: "Delete this image?" }))
      .toBeVisible();
    expect(state.removed).toEqual([]);
    await screen.getByRole("button", { name: "Delete image", exact: true }).click();

    await expect.poll(() => state.removed).toEqual(["11"]);
    await expect.poll(() => tiles().length).toBe(1);
  });

  it("should_upload_a_chosen_file_and_retry_it_after_a_failure", async () => {
    const state = gallery();
    state.failNext = true;
    const { screen } = await open(state);

    await screen.getByLabelText("Add images").upload(file());

    await expect.element(screen.getByText(`Couldn’t upload ${FILE_NAME}`)).toBeVisible();
    await screen.getByRole("button", { name: "Retry" }).click();
    await expect.poll(() => tiles().length).toBe(3);
    expect(state.uploads).toBe(2);
  });

  it("should_size_the_retry_button_to_the_control_height", async () => {
    const state = gallery();
    state.failNext = true;
    const { screen } = await open(state);

    await screen.getByLabelText("Add images").upload(file());

    const retry = screen.getByRole("button", { name: "Retry" });
    await expect.element(retry).toBeVisible();
    expect(heightOf(retry.element())).toBe(controlHeight());
  });

  it("should_size_the_cancel_button_of_a_pending_upload_to_the_control_height", async () => {
    const state = gallery();
    state.hold = new Promise(() => undefined);
    const { screen } = await open(state);

    await screen.getByLabelText("Add images").upload(file());

    const cancel = screen.getByRole("button", { name: `Cancel ${FILE_NAME}` });
    await expect.element(cancel).toBeVisible();
    expect(heightOf(cancel.element())).toBe(controlHeight());
    expect(cancel.element().getBoundingClientRect().width).toBe(controlHeight());
  });

  it("should_cancel_an_upload_in_flight", async () => {
    const state = gallery();
    let release: () => void = () => undefined;
    state.hold = new Promise((resolve) => {
      release = resolve;
    });
    const { screen } = await open(state);

    await screen.getByLabelText("Add images").upload(file());
    await expect.element(screen.getByText(`Uploading ${FILE_NAME}`)).toBeVisible();
    await screen.getByRole("button", { name: `Cancel ${FILE_NAME}` }).click();

    await expect.element(screen.getByText(`Uploading ${FILE_NAME}`)).not.toBeInTheDocument();
    release();
    expect(tiles()).toHaveLength(2);
  });

  it("should_show_the_share_of_the_file_sent_while_it_uploads", async () => {
    const state = gallery();
    state.hold = new Promise(() => undefined);
    const base = createTestAdmin([...handlers(state), ...emptyLists()]);
    const admin = {
      ...base,
      invoke: (...[id, input, options]: Parameters<typeof base.invoke>) => {
        options?.onUploadProgress?.(HALF_SENT, FILE_BYTES);
        return base.invoke(id, input, options);
      },
    };
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, { admin });
    await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();

    await screen.getByLabelText("Add images").upload(file());

    const bar = screen.getByRole("progressbar", { name: `Uploading ${FILE_NAME}` });
    await expect.element(bar).toHaveAttribute("aria-valuenow", String(HALF_PERCENT));
  });

  it("should_manage_images_in_their_own_section_of_the_edit_page", async () => {
    const state = gallery();
    const { screen } = await renderShell(`/products/${PRODUCT_ID}/edit`, {
      handlers: handlers(state),
    });

    await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();
    await expect
      .element(screen.getByText("Drag to reorder. Changes save right away."))
      .toBeVisible();
    await screen.getByRole("button", { name: "Delete image 2" }).click();
    await screen.getByRole("button", { name: "Delete image", exact: true }).click();

    await expect.poll(() => state.removed).toEqual(["12"]);
  });

  it.each([
    ["read only", { readOnly: true }],
    ["absent from updates", { readOnly: false, absentFrom: ["update" as const] }],
  ])(
    "should_leave_a_gallery_without_operations_off_the_edit_page_when_it_is_%s",
    async (_case, rule) => {
      const state = gallery();
      const part = { nullable: true, readOnly: true, required: false } as const;
      const admin = createTestAdmin([...handlers(state), ...emptyLists()], {
        resources: {
          products: {
            fields: {
              covers: {
                type: "list",
                label: "Covers",
                ...rule,
                items: {
                  ...part,
                  name: "cover",
                  type: "object",
                  label: "Cover",
                  fields: [
                    { ...part, name: "url", type: "image", label: "Image" },
                    { ...part, name: "width", type: "integer", label: "Width" },
                  ],
                },
              },
            },
          },
        },
      });
      const { screen } = await renderShell(`/products/${PRODUCT_ID}/edit`, { admin });

      await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();
      expect(screen.getByRole("heading", { name: "Covers" }).query()).toBeNull();
    },
  );

  it("should_not_offer_reordering_when_the_gallery_has_no_order_operation", async () => {
    const state = gallery();
    const admin = createTestAdmin([...handlers(state), ...emptyLists()]);
    const withoutOrder = {
      ...admin,
      config: {
        ...admin.config,
        operations: admin.config.operations.filter(
          (operation) => !(operation.method === "put" && operation.path.endsWith("/images/order")),
        ),
      },
    };
    const { screen } = await renderShell(`/products/${PRODUCT_ID}/edit`, { admin: withoutOrder });

    const heading = screen.getByRole("heading", { name: "Images" });
    await expect.element(heading).toBeVisible();
    expect(screen.getByText("Drag to reorder. Changes save right away.").query()).toBeNull();
    expect(heading.element().parentElement?.textContent).toContain("Changes save right away.");
  });

  it("should_keep_the_gallery_when_its_images_carry_item_operations", async () => {
    const state = gallery();
    const admin = createTestAdmin([...handlers(state), ...emptyLists()], {
      resources: {
        products: {
          fields: {
            images: {
              itemOperations: {
                create: "products.images.store",
                delete: "products.images.destroy",
                key: "id",
              },
            },
          },
        },
      },
    });
    const { screen } = await renderShell(`/products/${PRODUCT_ID}`, { admin });
    await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();

    expect(tiles()).toHaveLength(2);
    await screen.getByRole("button", { name: "Delete image 1" }).click();
    await screen.getByRole("button", { name: "Delete image", exact: true }).click();

    await expect.poll(() => state.removed).toEqual(["11"]);
  });

  it("should_have_no_accessibility_violations_with_images_and_the_drop_zone", async () => {
    await open(gallery());

    expect(await axeViolations()).toEqual([]);
  });
});
