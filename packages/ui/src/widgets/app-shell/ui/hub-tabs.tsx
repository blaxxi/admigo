import { useRouter } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { ROUTE_PATHS } from "@/shared/config";
import { Tabs } from "@/shared/ui/blocks";
import { useNavBadges } from "../model/use-nav-badges";
import type { NavLeaf } from "../model/nav-groups";
import { leafKey } from "./nav-badges";
import { useLeafLabel, useNavSpot, useOnLeafPage } from "../model/nav-sections";

export function HubTabs(): ReactElement | null {
  const spot = useNavSpot();
  const own = useOnLeafPage();
  const badges = useNavBadges();
  const leafLabel = useLeafLabel();
  const router = useRouter();
  const hub = spot?.hub;
  if (spot === undefined || hub === undefined || hub.leaves.length < 2 || !own) return null;
  const href = (leaf: NavLeaf) =>
    leaf.kind === "page"
      ? leaf.page.path
      : router.buildLocation({ to: ROUTE_PATHS.list, params: { resource: leaf.def.name } })
          .pathname;
  return (
    <div data-slot="nav-hub-tabs" className="shrink-0 border-b border-border px-(--gutter)">
      <Tabs
        className="border-b-0"
        label={hub.label}
        value={leafKey(spot.leaf)}
        items={hub.leaves.map((leaf) => {
          const count = badges.get(leafKey(leaf))?.count;
          return {
            value: leafKey(leaf),
            label: leafLabel(leaf),
            href: href(leaf),
            ...(count === undefined ? {} : { count }),
          };
        })}
      />
    </div>
  );
}
