import { describe, expect, it } from "vitest";
import {
  combosOf,
  DEFAULT_VIEWPORTS,
  kindOf,
  parseRoute,
  parseViewports,
  routeLabel,
  stateScope,
} from "../crawl.ts";

describe("parseViewports", () => {
  it("should_read_width_and_height_when_given_a_list", () => {
    expect(parseViewports("1920x1080, 390x844")).toEqual([
      { width: 1920, height: 1080 },
      { width: 390, height: 844 },
    ]);
  });

  it("should_cover_the_form_breakpoint_widths_when_no_viewports_are_given", () => {
    const widths = parseViewports(DEFAULT_VIEWPORTS).map((viewport) => viewport.width);

    expect(widths).toEqual(expect.arrayContaining([1920, 1440, 1366, 1280, 1190, 1100, 390]));
  });

  it("should_reject_a_viewport_when_it_is_malformed", () => {
    expect(() => parseViewports("wide")).toThrow(/wide/);
  });
});

describe("combosOf", () => {
  it("should_use_the_offcanvas_sidebar_once_when_the_viewport_is_narrow", () => {
    const combos = combosOf([{ width: 390, height: 844 }], ["light"], ["expanded", "collapsed"]);

    expect(combos.map((combo) => combo.sidebar)).toEqual(["offcanvas"]);
  });

  it("should_cross_every_scheme_and_sidebar_when_the_viewport_is_wide", () => {
    const combos = combosOf(
      [{ width: 1440, height: 900 }],
      ["light", "dark"],
      ["expanded", "collapsed"],
    );

    expect(combos.map((combo) => combo.label)).toEqual([
      "1440x900 light expanded",
      "1440x900 light collapsed",
      "1440x900 dark expanded",
      "1440x900 dark collapsed",
    ]);
  });
});

describe("kindOf", () => {
  it("should_call_the_root_a_dashboard_when_it_does_not_redirect", () => {
    expect(kindOf("/", [])).toBe("dashboard");
  });

  it("should_call_a_path_a_record_when_it_extends_a_list", () => {
    expect(kindOf("/orders/12", ["/orders"])).toBe("record");
  });

  it("should_call_the_sign_in_pages_auth_even_when_named_like_a_list", () => {
    expect(kindOf("/sign-in", ["/sign-in"])).toBe("auth");
    expect(kindOf("/sign-in/callback", ["/sign-in"])).toBe("auth");
  });

  it("should_call_a_nav_path_a_list_when_it_is_listed", () => {
    expect(kindOf("/orders", ["/orders"])).toBe("list");
  });
});

describe("parseRoute", () => {
  it("should_read_an_interaction_state_when_the_route_names_one", () => {
    expect(parseRoute("/products@facet", ["/products"])).toEqual({
      path: "/products",
      kind: "list",
      state: "facet",
    });
  });

  it("should_read_the_editing_state_when_a_list_route_names_it", () => {
    expect(parseRoute("/products@editing", ["/products"])).toEqual({
      path: "/products",
      kind: "list",
      state: "editing",
    });
  });

  it("should_read_the_expired_state_when_a_route_asks_for_the_re_auth_dialog", () => {
    expect(parseRoute("/customers/new@expired", ["/customers"])).toEqual({
      path: "/customers/new",
      kind: "record",
      state: "expired",
    });
  });

  it("should_scope_the_expired_state_to_the_open_dialog", () => {
    expect(stateScope("expired")).toBe("[data-slot=reauth-dialog]");
    expect(stateScope("facet")).toBeUndefined();
    expect(stateScope(undefined)).toBeUndefined();
  });

  it("should_call_a_board_path_a_list_when_its_list_is_listed", () => {
    expect(kindOf("/orders?board=", ["/orders"])).toBe("list");
  });

  it("should_read_a_dialog_state_with_its_trigger_index", () => {
    const route = parseRoute("/accounts/7@dialog:2", ["/accounts"]);

    expect(route).toEqual({ path: "/accounts/7", kind: "record", state: "dialog", trigger: 2 });
    expect(routeLabel(route)).toBe("/accounts/7 (dialog 2)");
    expect(stateScope("dialog")).toBe("[role=dialog], [role=alertdialog]");
  });

  it("should_reject_a_state_when_it_is_unknown", () => {
    expect(() => parseRoute("/products@hovered", ["/products"])).toThrow(/hovered/);
  });

  it("should_label_a_state_after_its_path_when_the_report_lists_routes", () => {
    expect(routeLabel({ path: "/products/new", kind: "other", state: "submitted" })).toBe(
      "/products/new (submitted)",
    );
  });
});
