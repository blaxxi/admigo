import { readFileSync } from "node:fs";
import type { ResourceDef } from "@admigo/core";
import { introspectGraphql } from "@admigo/core/graphql";
import { introspectPostgrest } from "@admigo/core/postgrest";
import {
  Album02Icon,
  BlockedIcon,
  BrickWallShieldIcon,
  SecurityLockIcon,
  Building03Icon,
  Image01Icon,
  PaintBoardIcon,
  Router01Icon,
  ServerStack02Icon,
  Shield01Icon,
  MailAdd01Icon,
  ShoppingBag01Icon,
  TaskDone01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { describe, expect, it } from "vitest";
import teamflowSpec from "../../../../core/test/fixtures/teamflow.postgrest.json" with { type: "json" };
import { resourceIcons } from "../../../src/entities/resource/model/icons";
import { createTestAdmin } from "../../factories";

function listable(name: string): ResourceDef {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [
      { name: "id", label: "Id", type: "integer", nullable: false, readOnly: true, required: true },
    ],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

const FLEETWATCH_SDL = readFileSync(
  new URL("../../../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
  "utf8",
);

const DEMOS: Readonly<Record<string, readonly ResourceDef[]>> = {
  lumen: createTestAdmin().resources.map((resource) => resource.def),
  teamflow: introspectPostgrest(teamflowSpec, { baseUrl: "http://teamflow.test" }).config.resources,
  fleetwatch: introspectGraphql(FLEETWATCH_SDL, { endpoint: "http://fleetwatch.test/graphql" })
    .config.resources,
};

describe("resourceIcons", () => {
  it.each(Object.keys(DEMOS))("should_give_every_%s_nav_item_its_own_icon", (demo) => {
    const defs = DEMOS[demo] ?? [];
    const icons = resourceIcons(defs);

    const listed = defs.filter((def) => def.operations.list).map((def) => icons.get(def.name));

    expect(new Set(listed).size).toBe(listed.length);
  });

  it("should_infer_icons_from_resource_names", () => {
    const icons = resourceIcons(DEMOS["teamflow"] ?? []);

    expect(icons.get("tasks")).toBe(TaskDone01Icon);
    expect(icons.get("invitations")).toBe(MailAdd01Icon);
    expect(icons.get("organizations")).toBe(Building03Icon);
    expect(resourceIcons(DEMOS["lumen"] ?? []).get("orders")).toBe(ShoppingBag01Icon);
  });

  it("should_prefer_the_configured_icon_and_move_a_clash_to_the_next_choice", () => {
    const icons = resourceIcons(DEMOS["teamflow"] ?? [], { usage: "plan", monthly_usage: "plan" });

    expect(icons.get("usage")).toBeUndefined();
    expect(icons.get("monthly_usage")).not.toBe(icons.get("subscriptions"));
    expect([icons.get("monthly_usage"), icons.get("subscriptions")]).toContain(Wallet01Icon);
  });

  it("should_infer_operations_icons_for_colors_images_proxies_servers_and_quarantine", () => {
    const icons = resourceIcons(
      ["fabric-colors", "pictures", "galleries", "proxies", "servers", "quarantined-entries"].map(
        listable,
      ),
    );

    expect(icons.get("fabric-colors")).toBe(PaintBoardIcon);
    expect(icons.get("pictures")).toBe(Image01Icon);
    expect(icons.get("galleries")).toBe(Album02Icon);
    expect(icons.get("proxies")).toBe(Router01Icon);
    expect(icons.get("servers")).toBe(ServerStack02Icon);
    expect(icons.get("quarantined-entries")).toBe(Shield01Icon);
  });

  it("should_give_a_held_back_resource_a_security_icon_even_when_it_has_a_photo", () => {
    const photo = {
      name: "photo",
      label: "Photo",
      type: "image",
      nullable: true,
      readOnly: true,
      required: false,
    } as const;
    const quarantine = { ...listable("quarantine"), fields: [...listable("x").fields, photo] };
    const defs = [
      listable("bans"),
      listable("fraud-checks"),
      quarantine,
      listable("irrelevant-entries"),
      listable("held-entries"),
    ];

    const icons = resourceIcons(defs);

    const security = [Shield01Icon, SecurityLockIcon, BlockedIcon, BrickWallShieldIcon];
    expect(security).toContain(icons.get("quarantine"));
    expect(security).toContain(icons.get("irrelevant-entries"));
    expect(security).toContain(icons.get("held-entries"));
  });

  it("should_leave_a_resource_with_an_own_icon_element_out_of_the_inferred_set", () => {
    const icons = resourceIcons(DEMOS["teamflow"] ?? [], { tasks: { type: "svg" } });

    expect(icons.has("tasks")).toBe(false);
  });
});
