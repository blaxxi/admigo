import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
  readStored,
  storedSetting,
  useStoredJson,
  useStoredSetting,
  writeStored,
  writeStoredJson,
} from "../../../src/shared/lib";

const KEY = "admigo:test-density";
const DENSITIES = ["compact", "cozy"] as const;
type Density = (typeof DENSITIES)[number];

function refuseWrites() {
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
});

describe("readStored and writeStored", () => {
  it("should_keep_local_and_session_values_apart", () => {
    writeStored(KEY, "local");
    writeStored(KEY, "session", "session");

    expect(readStored(KEY)).toBe("local");
    expect(readStored(KEY, "session")).toBe("session");
  });

  it("should_read_nothing_when_the_key_was_never_written", () => {
    expect(readStored(KEY)).toBeUndefined();
  });

  it("should_report_a_refused_write_instead_of_throwing", () => {
    refuseWrites();

    expect(writeStored(KEY, "local")).toBe(false);
  });

  it("should_read_nothing_when_storage_refuses_reads", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Denied", "SecurityError");
    });

    expect(readStored(KEY)).toBeUndefined();
  });
});

describe("storedSetting", () => {
  it("should_read_only_known_values", () => {
    const setting = storedSetting<Density>(KEY, DENSITIES);
    localStorage.setItem(KEY, "huge");

    expect(setting.read()).toBeUndefined();

    setting.write("cozy");
    expect(setting.read()).toBe("cozy");
  });

  it("should_accept_values_by_a_guard", () => {
    const setting = storedSetting(KEY, (value): value is `${number}` => /^\d+$/.test(value));
    localStorage.setItem(KEY, "12");

    expect(setting.read()).toBe("12");
  });

  it("should_keep_a_value_in_memory_and_notify_when_storage_refuses_it", () => {
    const setting = storedSetting<Density>(KEY, DENSITIES);
    const listener = vi.fn();
    const unsubscribe = setting.subscribe(listener);
    refuseWrites();

    setting.write("compact");

    expect(setting.read()).toBe("compact");
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it("should_stop_notifying_after_unsubscribe", () => {
    const setting = storedSetting<Density>(KEY, DENSITIES);
    const listener = vi.fn();
    setting.subscribe(listener)();

    setting.write("cozy");

    expect(listener).not.toHaveBeenCalled();
  });

  it("should_rerender_with_the_written_value_and_fall_back_before_it", async () => {
    const setting = storedSetting<Density>(KEY, DENSITIES);
    const hook = await renderHook(() => useStoredSetting(setting, "cozy"));
    expect(hook.result.current).toBe("cozy");

    await hook.act(() => setting.write("compact"));

    expect(hook.result.current).toBe("compact");
  });
});

describe("stored json", () => {
  const parse = (value: unknown) => (Array.isArray(value) ? value : []);

  it("should_parse_the_written_json", async () => {
    const hook = await renderHook(() => useStoredJson(KEY, parse));

    await hook.act(() => writeStoredJson(KEY, ["name", "price"]));

    expect(hook.result.current).toEqual(["name", "price"]);
  });

  it("should_hand_the_parser_nothing_when_the_stored_text_is_not_json", async () => {
    localStorage.setItem(KEY, "{broken");
    const hook = await renderHook(() => useStoredJson(KEY, parse));

    expect(hook.result.current).toEqual([]);
  });

  it("should_keep_json_in_memory_when_storage_refuses_it", async () => {
    const hook = await renderHook(() => useStoredJson(KEY, parse));
    refuseWrites();

    await hook.act(() => writeStoredJson(KEY, ["sku"]));

    expect(hook.result.current).toEqual(["sku"]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
