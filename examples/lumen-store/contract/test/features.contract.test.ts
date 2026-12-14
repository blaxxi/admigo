import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LUMEN_URL, waitForServer } from "../src/lumen.js";
import { createSession } from "../src/session.js";
import type { Session } from "../src/session.js";

const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);
const run = Date.now();
const sessions: Partial<Record<"admin" | "manager" | "support", Session>> = {};
const cleanup: string[] = [];
let productId: number;
let customerId: number;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  return value as Record<string, unknown>;
}

function items(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("Expected a JSON array");
  return value.map(object);
}

function id(value: Record<string, unknown>): number {
  if (typeof value["id"] !== "number") throw new Error("Expected a numeric id");
  return value["id"];
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  role: keyof typeof sessions = "admin",
): Promise<Response> {
  const session = sessions[role];
  if (session === undefined) throw new Error(`Missing ${role} session`);
  return session.fetch(`${LUMEN_URL}/api${path}`, {
    method,
    ...(body instanceof FormData
      ? { body }
      : body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

async function json(response: Response, status = 200): Promise<Record<string, unknown>> {
  const value: unknown = await response.json();
  expect(response.status, JSON.stringify(value)).toBe(status);
  return object(value);
}

function upload(): FormData {
  const form = new FormData();
  form.set("image", new Blob([PNG], { type: "image/png" }), "lamp.png");
  return form;
}

beforeAll(async () => {
  await waitForServer();
  for (const role of ["admin", "manager", "support"] as const) {
    const session = createSession(LUMEN_URL);
    await session.login(`${role}@lumen.test`, "password");
    sessions[role] = session;
  }
  const category = items((await json(await request("GET", "/categories")))["data"])[0];
  if (category === undefined) throw new Error("Missing seed category");
  const product = object(
    (
      await json(
        await request("POST", "/products", {
          name: { en: `Gallery ${run}`, de: `Schreibtischlicht ${run}`, ru: `Светильник ${run}` },
          description: { en: "Brass desk lamp", de: `Messingfuß ${run}` },
          category_id: id(category),
          price: 45,
          status: "draft",
        }),
        201,
      )
    )["data"],
  );
  productId = id(product);
  cleanup.push(`/products/${productId}`);
  const customer = object(
    (
      await json(
        await request("POST", "/customers", {
          name: "Gallery customer",
          email: `features-${run}@example.com`,
        }),
        201,
      )
    )["data"],
  );
  customerId = id(customer);
  cleanup.push(`/customers/${customerId}`);
});

afterAll(async () => {
  for (const path of cleanup.reverse()) {
    const response = await request("DELETE", path);
    await response.body?.cancel();
    expect([204, 404]).toContain(response.status);
  }
});

describe("feature endpoint contracts", () => {
  it("uploads, serves, reorders and deletes gallery images", async () => {
    const first = object(
      (await json(await request("POST", `/products/${productId}/images`, upload()), 201))["data"],
    );
    const second = object(
      (
        await json(await request("POST", `/products/${productId}/images`, upload(), "manager"), 201)
      )["data"],
    );
    expect(first).toMatchObject({ width: 1, height: 1, position: 0 });
    expect(second).toMatchObject({ width: 1, height: 1, position: 1 });
    const publicImage = await fetch(String(first["url"]));
    expect(publicImage.status).toBe(200);
    expect(publicImage.headers.get("Content-Type")).toContain("image/png");
    expect((await publicImage.arrayBuffer()).byteLength).toBe(PNG.byteLength);
    const ordered = object(
      (
        await json(
          await request("PUT", `/products/${productId}/images/order`, {
            ids: [id(second), id(first)],
          }),
        )
      )["data"],
    );
    expect(items(ordered["images"]).map(id)).toEqual([id(second), id(first)]);
    expect(ordered["image_url"]).toBe(second["url"]);
    await json(
      await request("PUT", `/products/${productId}/images/order`, { ids: [id(first)] }),
      422,
    );
    await json(await request("DELETE", `/products/1/images/${id(first)}`), 404);
    expect((await request("DELETE", `/products/${productId}/images/${id(second)}`)).status).toBe(
      204,
    );
    const remaining = object((await json(await request("GET", `/products/${productId}`)))["data"]);
    expect(remaining["image_url"]).toBe(first["url"]);
    expect((await request("DELETE", `/products/${productId}/images/${id(first)}`)).status).toBe(
      204,
    );
    const deleted = await fetch(String(first["url"]));
    expect([403, 404]).toContain(deleted.status);
    await deleted.body?.cancel();
  });

  it("validates uploads and blocks support gallery mutations", async () => {
    const invalid = new FormData();
    invalid.set("image", new Blob(["not an image"], { type: "image/png" }), "fake.png");
    const error = await json(await request("POST", `/products/${productId}/images`, invalid), 422);
    expect(object(error["errors"])).toHaveProperty("image");
    for (const [method, path, body] of [
      ["POST", `/products/${productId}/images`, upload()],
      ["PUT", `/products/${productId}/images/order`, { ids: [] }],
    ] as const) {
      expect((await request(method, path, body, "support")).status).toBe(403);
    }
  });

  it("polls an admin reindex job to completion through its Location", async () => {
    for (const role of ["manager", "support"] as const) {
      expect((await request("POST", "/products/reindex", undefined, role)).status).toBe(403);
    }
    const response = await request("POST", "/products/reindex");
    const accepted = object((await json(response, 202))["job"]);
    expect(accepted).toMatchObject({ status: "queued", progress: 0 });
    expect(response.headers.get("Location")).toBe(accepted["url"]);
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain("Location");
    const deadline = Date.now() + 20_000;
    let job = accepted;
    while (Date.now() < deadline) {
      job = object(
        (await json(await request("GET", `/jobs/${String(accepted["id"])}`, undefined, "support")))[
          "job"
        ],
      );
      expect(["queued", "running", "succeeded", "failed"]).toContain(job["status"]);
      expect(Number(job["progress"])).toBeGreaterThanOrEqual(0);
      expect(Number(job["progress"])).toBeLessThanOrEqual(100);
      if (job["status"] === "succeeded" || job["status"] === "failed") break;
      await delay(100);
    }
    expect(job).toMatchObject({ status: "succeeded", progress: 100 });
    expect(Number(object(job["result"])["indexed"])).toBeGreaterThanOrEqual(240);
    expect(object(job["result"])["checksum"]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("reveals an API key once, lists metadata and revokes it", async () => {
    const response = await request("POST", "/api-keys", { name: `Warehouse ${run}` });
    const created = await json(response, 201);
    const key = object(created["api_key"]);
    cleanup.push(`/api-keys/${id(key)}`);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(created["token"]).toMatch(/^lumen_[a-zA-Z0-9]{48}$/);
    expect(key["last4"]).toBe(String(created["token"]).slice(-4));
    const listed = await json(await request("GET", "/api-keys"));
    expect(items(listed["data"])).toContainEqual(key);
    expect(JSON.stringify(listed)).not.toContain(String(created["token"]));
    expect(JSON.stringify(listed)).not.toContain("token_hash");
    for (const role of ["manager", "support"] as const) {
      expect((await request("POST", "/api-keys", { name: "Forbidden" }, role)).status).toBe(403);
      expect((await request("GET", "/api-keys", undefined, role)).status).toBe(403);
      expect((await request("DELETE", `/api-keys/${id(key)}`, undefined, role)).status).toBe(403);
    }
    expect((await request("DELETE", `/api-keys/${id(key)}`)).status).toBe(204);
    const after = await json(await request("GET", `/api-keys?filter[id]=${id(key)}`));
    expect(after["data"]).toEqual([]);
  });

  it("returns localized objects, searches every locale and requires English", async () => {
    for (const term of [`Schreibtischlicht ${run}`, `Светильник ${run}`, `Messingfuß ${run}`]) {
      const result = await json(
        await request("GET", `/products?filter[search]=${encodeURIComponent(term)}`),
      );
      expect(items(result["data"]).map(id)).toEqual([productId]);
    }
    const error = await json(
      await request("PUT", `/products/${productId}`, { name: { de: "Lampe" } }),
      422,
    );
    expect(object(error["errors"])).toHaveProperty(["name.en"]);
    const updated = object(
      (
        await json(
          await request("PUT", `/products/${productId}`, {
            name: { en: "Updated lamp", de: "Neue Lampe" },
          }),
        )
      )["data"],
    );
    expect(updated["name"]).toEqual({ en: "Updated lamp", de: "Neue Lampe" });
  });

  it("roundtrips contact arrays and returns item-path validation errors", async () => {
    const contacts = {
      phones: [{ label: "mobile", number: "+4915112345678" }],
      socials: [{ network: "github", url: "https://github.com/example" }],
    };
    const updated = object(
      (await json(await request("PUT", `/customers/${customerId}`, contacts, "manager")))["data"],
    );
    expect(updated).toMatchObject(contacts);
    const error = await json(
      await request("PUT", `/customers/${customerId}`, {
        phones: [...contacts.phones, ...contacts.phones],
      }),
      422,
    );
    expect(object(error["errors"])).toHaveProperty(["phones.1.number"]);
    expect((await request("PUT", `/customers/${customerId}`, contacts, "support")).status).toBe(
      403,
    );
    const cleared = object(
      (await json(await request("PUT", `/customers/${customerId}`, { phones: [], socials: [] })))[
        "data"
      ],
    );
    expect(cleared).toMatchObject({ phones: [], socials: [] });
  });

  it("creates, lists, shows, updates and deletes tags and product assignments", async () => {
    const first = object(
      (
        await json(
          await request("POST", "/tags", { name: `Popular ${run}`, color: "amber" }, "manager"),
          201,
        )
      )["data"],
    );
    const second = object(
      (
        await json(
          await request("POST", "/tags", { name: `Handmade ${run}`, color: "violet" }),
          201,
        )
      )["data"],
    );
    cleanup.push(`/tags/${id(first)}`, `/tags/${id(second)}`);
    const listed = await json(
      await request("GET", `/tags?filter[id]=${id(first)},${id(second)}`, undefined, "support"),
    );
    expect(items(listed["data"]).map(id)).toEqual([id(first), id(second)]);
    expect((await json(await request("GET", `/tags/${id(first)}`)))["data"]).toEqual(first);
    const updated = object(
      (await json(await request("PUT", `/tags/${id(first)}`, { color: "blue" })))["data"],
    );
    expect(updated["color"]).toBe("blue");
    await json(
      await request("POST", `/products/${productId}/tags`, { ids: [id(first), id(second)] }),
    );
    const filtered = await json(
      await request("GET", `/products?filter[tags][in]=${id(first)},${id(second)}`),
    );
    expect(items(filtered["data"]).map(id)).toEqual([productId]);
    const synced = object(
      (await json(await request("PUT", `/products/${productId}/tags`, { ids: [id(second)] })))[
        "data"
      ],
    );
    expect(synced["tags"]).toEqual([{ id: id(second), name: second["name"] }]);
    expect((await request("DELETE", `/products/${productId}/tags/${id(second)}`)).status).toBe(204);
    await json(await request("PUT", `/products/${productId}/tags`, { ids: [999999] }), 422);
    expect(
      (await request("POST", "/tags", { name: "Forbidden", color: "red" }, "support")).status,
    ).toBe(403);
    expect(
      (await request("PUT", `/products/${productId}/tags`, { ids: [] }, "support")).status,
    ).toBe(403);
    expect((await request("DELETE", `/tags/${id(first)}`)).status).toBe(204);
    await json(await request("GET", `/tags/${id(first)}`), 404);
  });

  it("applies allowed order moves and returns a code for rejected moves", async () => {
    const pending = items(
      (await json(await request("GET", "/orders?filter[status]=pending&per_page=1")))["data"],
    )[0];
    if (pending === undefined) throw new Error("Missing pending order");
    const path = `/orders/${id(pending)}`;
    expect((await request("PATCH", path, { status: "paid" }, "support")).status).toBe(403);
    const invalid = await json(await request("PATCH", path, { status: "shipped" }), 422);
    expect(invalid["code"]).toBe("invalid_order_transition");
    expect(object(invalid["errors"])).toHaveProperty("status");
    for (const status of ["paid", "shipped", "refunded"]) {
      const updated = object(
        (await json(await request("PATCH", path, { status }, "manager")))["data"],
      );
      expect(updated["status"]).toBe(status);
    }
    await json(await request("PATCH", path, { status: "paid" }), 422);
    expect(
      (await request("POST", `${path}/refund`, { amount: 1, reason: "Forbidden" }, "support"))
        .status,
    ).toBe(403);
  });
});
