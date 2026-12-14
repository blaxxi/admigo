import { describe, expect, it } from "vitest";
import { routeSlugs } from "../../../src/shared/lib/routing/slugs";

describe("route slugs", () => {
  it.each([
    ["activity_log", "activity-log"],
    ["api_keys", "api-keys"],
    ["monthlyUsage", "monthly-usage"],
    ["public.task_labels", "public-task-labels"],
    ["api-keys", "api-keys"],
    ["Orders", "orders"],
  ])("should_turn_%s_into_%s", (name, slug) => {
    expect(routeSlugs([name]).slug(name)).toBe(slug);
  });

  it("should_resolve_a_slug_and_the_raw_name_back_to_the_resource", () => {
    const slugs = routeSlugs(["activity_log", "tasks"]);

    expect(slugs.name("activity-log")).toBe("activity_log");
    expect(slugs.name("activity_log")).toBe("activity_log");
    expect(slugs.name("unknown")).toBeUndefined();
  });

  it("should_number_colliding_slugs_in_resource_order", () => {
    const slugs = routeSlugs(["api_keys", "apiKeys"]);

    expect([slugs.slug("api_keys"), slugs.slug("apiKeys")]).toEqual(["api-keys", "api-keys-2"]);
    expect(slugs.name("api-keys-2")).toBe("apiKeys");
  });

  it("should_use_a_configured_slug", () => {
    const slugs = routeSlugs(["activity_log"], { activity_log: "events" });

    expect(slugs.slug("activity_log")).toBe("events");
    expect(slugs.name("events")).toBe("activity_log");
  });

  it("should_keep_an_unknown_name_as_it_is", () => {
    expect(routeSlugs([]).slug("custom")).toBe("custom");
  });
});
