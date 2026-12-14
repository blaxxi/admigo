import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ListBanner, MetricsBand, useListMeta } from "../../src";
import type { BandMetric, ListBannerRule } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TO_SEND = 4;
const SENT = 11;
const LOST = 2;
const OVERRIDES = {
  resources: { orders: { listing: { meta: { kpis: "kpis", gate: "gate" } } } },
};

interface Gate {
  readonly enabled: boolean;
  readonly reason: string;
}

function listed(gate: Gate) {
  return http.get(`${LUMEN_BASE_URL}/orders`, () =>
    HttpResponse.json({
      data: [order(1)],
      meta: { total: 1 },
      kpis: { to_send: TO_SEND, sent: SENT, lost: LOST },
      gate,
    }),
  );
}

function admin(gate: Gate = { enabled: false, reason: "Paused by the owner" }) {
  return createTestAdmin([listed(gate), lumen.list("customers", [])], OVERRIDES);
}

function gateOf(meta: Readonly<Record<string, unknown>>): Gate | undefined {
  const gate = meta["gate"];
  if (typeof gate !== "object" || gate === null) return undefined;
  const enabled: unknown = Reflect.get(gate, "enabled");
  const reason: unknown = Reflect.get(gate, "reason");
  return typeof enabled === "boolean" && typeof reason === "string"
    ? { enabled, reason }
    : undefined;
}

const PAUSED: ListBannerRule = (meta) => {
  const gate = gateOf(meta);
  return gate === undefined || gate.enabled
    ? undefined
    : { tone: "warning", title: "Sending is paused", description: gate.reason };
};

const TILES: readonly BandMetric[] = [
  {
    kind: "meta",
    label: "To send",
    value: "kpis.to_send",
    hint: (meta) => `${String(Reflect.get(Object(meta["kpis"]), "sent"))} sent`,
  },
  {
    kind: "meta",
    label: "Lost",
    value: "kpis.lost",
    tone: (value) => (value > 0 ? "error" : undefined),
  },
  { kind: "meta", label: "Missing", value: "kpis.nothing" },
];

function MetaProbe() {
  const meta = useListMeta("orders");
  return (
    <output data-testid="probe">
      {meta.status === "ready" ? String(gateOf(meta.meta)?.reason) : meta.status}
    </output>
  );
}

describe("list response extras", () => {
  it("should_show_kpi_tiles_and_a_toned_banner_from_the_list_response_on_the_list_page", async () => {
    const { screen } = await renderShell("/orders", {
      admin: admin(),
      metrics: { orders: TILES },
      banners: { orders: PAUSED },
    });

    const region = screen.getByRole("region", { name: "Orders metrics" });
    await expect.element(region.getByText("To send")).toBeVisible();
    await expect.element(region.getByText(`${String(SENT)} sent`)).toBeVisible();
    await expect.poll(() => tile("To send")?.textContent).toContain(String(TO_SEND));
    expect(tile("Lost")?.querySelector("[data-tone]")?.getAttribute("data-tone")).toBe("error");
    expect(region.getByText("Missing").query()).toBeNull();
    const banner = screen.getByRole("status").filter({ hasText: "Sending is paused" });
    await expect.element(banner).toBeVisible();
    await expect.element(banner.getByText("Paused by the owner")).toBeVisible();
    expect(banner.element().closest('[data-slot="list-banner"]')?.getAttribute("data-tone")).toBe(
      "warning",
    );
  });

  it("should_leave_the_banner_out_when_its_rule_returns_nothing", async () => {
    const { screen } = await renderShell("/orders", {
      admin: admin({ enabled: true, reason: "" }),
      banners: { orders: PAUSED },
    });

    await expect.element(screen.getByText("Customer 1").first()).toBeVisible();
    expect(document.querySelector('[data-slot="list-banner"]')).toBeNull();
  });

  it("should_place_the_band_tiles_banner_and_hook_in_a_user_page", async () => {
    const screen = await renderWithProviders(
      <>
        <ListBanner resource="orders" banner={PAUSED} />
        <MetricsBand resource="orders" metrics={TILES} />
        <MetaProbe />
      </>,
      { admin: admin() },
    );

    await expect.element(screen.getByText("Sending is paused")).toBeVisible();
    await expect.element(screen.getByTestId("probe")).toHaveTextContent("Paused by the owner");
    await expect.poll(() => tile("To send")?.textContent).toContain(String(TO_SEND));
  });
});

function tile(label: string): Element | undefined {
  return [...document.querySelectorAll('[data-slot="metrics-tile"]')].find((node) =>
    node.textContent?.startsWith(label),
  );
}
