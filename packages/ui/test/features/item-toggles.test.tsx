import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, lumenSpecWith, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const CHANNELS = ["web", "shop", "mail"] as const;
const ATTACH = "orders.channels.attach";
const DETACH = "orders.channels.detach";
const CHANNEL_PATH = `${LUMEN_BASE_URL}/orders/:order/channels/:channel`;
const ASSIGNED = [{ channel: "web", state: "live" }];

type FieldsOverride = NonNullable<NonNullable<ConfigOverrides["resources"]>[string]["fields"]>;
type Channels = Extract<FieldsOverride, Readonly<Record<string, unknown>>>[string];
type ItemOperations = NonNullable<Channels["itemOperations"]>;

function channelOperation(operationId: string) {
  return {
    operationId,
    tags: ["OrderChannel"],
    parameters: [
      { name: "order", in: "path", required: true, schema: { type: "integer" } },
      {
        name: "channel",
        in: "path",
        required: true,
        schema: { type: "string", enum: [...CHANNELS] },
      },
    ],
    responses: { "204": { description: "No content" } },
  };
}

function channelSpec() {
  const spec = lumenSpecWith({});
  Reflect.set(spec.paths, "/orders/{order}/channels/{channel}", {
    post: channelOperation(ATTACH),
    delete: channelOperation(DETACH),
  });
  return spec;
}

const itemText = { nullable: true, readOnly: true, required: false } as const;

function channelsField(operations: ItemOperations): Channels {
  return {
    type: "list",
    label: "Channels",
    items: {
      ...itemText,
      name: "channel",
      type: "object",
      label: "Channel",
      fields: [
        {
          ...itemText,
          name: "channel",
          type: "enum",
          label: "Channel",
          enumValues: [...CHANNELS],
        },
        { ...itemText, name: "state", type: "string", label: "State" },
      ],
    },
    itemOperations: operations,
  };
}

interface Traffic {
  readonly sent: string[];
}

function channelsAdmin(
  traffic: Traffic,
  operations: ItemOperations = {
    create: ATTACH,
    delete: DETACH,
    key: "channel",
    toggle: true,
    confirmDelete: false,
  },
  hold?: Promise<void>,
) {
  const record = order(ORDER_ID, { channels: ASSIGNED });
  return createTestAdmin(
    [
      http.post(CHANNEL_PATH, async ({ params }) => {
        traffic.sent.push(`POST ${String(params["order"])}/${String(params["channel"])}`);
        await hold;
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(CHANNEL_PATH, ({ params }) => {
        traffic.sent.push(`DELETE ${String(params["order"])}/${String(params["channel"])}`);
        return new HttpResponse(null, { status: 204 });
      }),
      lumen.record("orders", () => record),
      lumen.list("orders", [record]),
      lumen.list("customers", []),
    ],
    { resources: { orders: { fields: { channels: channelsField(operations) } } } },
    {},
    channelSpec(),
  );
}

function switchState(name: string): string | null {
  const own = page.getByRole("switch", { name, exact: true }).element();
  return own.getAttribute("aria-checked");
}

afterEach(clearToasts);

describe("embedded item toggles on a record page", () => {
  it("should_list_every_value_of_the_item_key_with_its_switch_on_when_assigned", async () => {
    const { screen } = await renderShell(`/orders/${String(ORDER_ID)}`, {
      admin: channelsAdmin({ sent: [] }),
    });

    const list = screen.getByRole("list", { name: "Channels" });
    await expect.element(list.getByRole("switch", { name: "Web" })).toBeVisible();
    expect(switchState("Web")).toBe("true");
    expect(switchState("Shop")).toBe("false");
    expect(switchState("Mail")).toBe("false");
    expect(screen.getByRole("button", { name: "Add channel" }).elements()).toHaveLength(0);
  });

  it("should_attach_a_value_when_its_switch_turns_on_and_detach_it_when_it_turns_off", async () => {
    const traffic: Traffic = { sent: [] };
    const { screen } = await renderShell(`/orders/${String(ORDER_ID)}`, {
      admin: channelsAdmin(traffic),
    });

    await screen.getByRole("switch", { name: "Shop" }).click();
    await expect.poll(() => traffic.sent).toEqual([`POST ${String(ORDER_ID)}/shop`]);
    await expectToast("Shop turned on");
    await expect.element(screen.getByRole("switch", { name: "Web" })).toBeEnabled();
    await screen.getByRole("switch", { name: "Web" }).click();

    await expect
      .poll(() => traffic.sent)
      .toEqual([`POST ${String(ORDER_ID)}/shop`, `DELETE ${String(ORDER_ID)}/web`]);
  });

  it("should_disable_every_switch_of_the_record_while_one_change_is_pending", async () => {
    let release = (): void => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const traffic: Traffic = { sent: [] };
    const { screen } = await renderShell(`/orders/${String(ORDER_ID)}`, {
      admin: channelsAdmin(traffic, undefined, hold),
    });

    await screen.getByRole("switch", { name: "Shop" }).click();
    await expect.poll(() => traffic.sent).toHaveLength(1);

    for (const name of ["Web", "Shop", "Mail"])
      await expect.element(screen.getByRole("switch", { name })).toBeDisabled();
    release();
    for (const name of ["Web", "Shop", "Mail"])
      await expect.element(screen.getByRole("switch", { name })).toBeEnabled();
  });
});

describe("embedded item toggles in a list", () => {
  it("should_open_a_row_into_the_switches_of_its_items", async () => {
    const traffic: Traffic = { sent: [] };
    const { screen } = await renderShell("/orders", {
      admin: channelsAdmin(traffic),
      rows: { orders: { children: "channels" } },
    });

    await screen.getByRole("button", { name: "Show 3 rows inside" }).click();
    const list = screen.getByRole("list", { name: "Channels" });
    await expect.element(list.getByRole("switch", { name: "Mail" })).toBeVisible();
    expect(switchState("Web")).toBe("true");
    await list.getByRole("switch", { name: "Mail" }).click();

    await expect.poll(() => traffic.sent).toEqual([`POST ${String(ORDER_ID)}/mail`]);
  });
});

describe("adding an item whose create needs its key in the path", () => {
  it("should_offer_the_missing_key_values_and_send_the_chosen_one_in_the_path", async () => {
    const traffic: Traffic = { sent: [] };
    const { screen } = await renderShell(`/orders/${String(ORDER_ID)}`, {
      admin: channelsAdmin(traffic, { create: ATTACH, delete: DETACH, key: "channel" }),
    });

    await screen.getByRole("button", { name: "Add channel" }).click();
    const menu = page.getByRole("menu");
    await expect.element(menu.getByRole("menuitem", { name: "Shop" })).toBeVisible();
    expect(menu.getByRole("menuitem", { name: "Web" }).elements()).toHaveLength(0);
    await menu.getByRole("menuitem", { name: "Mail" }).click();

    await expect.poll(() => traffic.sent).toEqual([`POST ${String(ORDER_ID)}/mail`]);
  });
});
