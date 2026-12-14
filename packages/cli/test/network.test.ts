import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { probe } from "../src/commands/probe.js";
import { assertRead, checkedUrl, getText, readOnlyFetch } from "../src/sources/network.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
async function api(body: unknown, redirect = false) {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    if (redirect) {
      res.writeHead(302, { Location: "/redirected" });
      res.end();
    } else {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  return { url: `http://127.0.0.1:${address.port}/products`, requests };
}
it("should_persist_shape_without_sampled_values_when_probe_read_is_consented", async () => {
  const server = await api([
    { id: 1, name: "private sampled name", token: "private sampled secret" },
  ]);
  const directory = await mkdtemp(join(tmpdir(), "admigo-probe-"));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, "probe.json");
  const generated = await probe(
    server.url,
    { output },
    {
      prompt: {
        text: async (_, value) => value,
        select: async (_, options) => options[0]!.value,
        confirm: async () => true,
        note: () => {},
      },
    },
  );
  expect(server.requests).toEqual(["GET /products"]);
  expect(generated.resources[0]?.source).toBe("probe");
  expect(await readFile(output, "utf8")).not.toContain("private sampled");
});
it("should_send_no_probe_requests_when_consent_is_refused", async () => {
  const server = await api([]);
  await expect(
    probe(
      server.url,
      {},
      {
        prompt: {
          text: async (_, value) => value,
          select: async (_, options) => options[0]!.value,
          confirm: async () => false,
          note: () => {},
        },
      },
    ),
  ).rejects.toThrow("consent");
  expect(server.requests).toEqual([]);
});
it("should_reject_redirects_when_consent_applies_to_the_requested_url", async () => {
  const server = await api({}, true);
  await expect(getText(server.url, { allowRead: true })).rejects.toThrow();
  expect(server.requests).toEqual(["GET /products"]);
});

it.each(["apikey", "key", "token", "access_token", "secret", "sig", "API_KEY", "client_secret"])(
  "should_reject_credential_urls_when_query_parameter_is_%s",
  (parameter) => {
    expect(() => checkedUrl(`https://example.test/api?${parameter}=private-value`)).toThrow(
      "auth integration",
    );
  },
);

it("should_preserve_query_parameters_when_they_are_not_credentials", () => {
  expect(checkedUrl("https://example.test/api?page=2&sort=name").search).toBe("?page=2&sort=name");
});

it.each(["localhost", "admin.localhost", "localhost.", "127.0.0.2", "[::1]"])(
  "should_allow_local_reads_when_host_is_%s",
  (host) => {
    expect(() => assertRead(`http://${host}:8000`, { allowRead: true })).not.toThrow();
  },
);

it.each([
  "localhost.example.test",
  "notlocalhost",
  "0.0.0.0",
  "host.docker.internal",
  "172.15.255.255",
  "172.32.0.1",
  "192.169.0.1",
])("should_require_remote_consent_when_host_is_%s", (host) => {
  expect(() => assertRead(`http://${host}:8000`, { allowRead: true })).toThrow("allow-production");
});

it("should_honor_caller_cancellation_when_read_only_fetch_is_aborted", async () => {
  const server = await api({});
  const controller = new AbortController();
  const reason = new Error("Caller cancelled");
  controller.abort(reason);
  await expect(
    readOnlyFetch({ allowRead: true })(server.url, { signal: controller.signal }),
  ).rejects.toThrow("Caller cancelled");
  expect(server.requests).toEqual([]);
});

it("should_honor_request_cancellation_when_read_only_fetch_receives_a_request", async () => {
  const server = await api({});
  const controller = new AbortController();
  controller.abort(new Error("Request cancelled"));
  await expect(
    readOnlyFetch({ allowRead: true })(new Request(server.url, { signal: controller.signal })),
  ).rejects.toThrow("Request cancelled");
  expect(server.requests).toEqual([]);
});

it("should_reject_oversized_sources_when_content_length_exceeds_the_limit", async () => {
  let consumed = false;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        consumed = true;
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  vi.stubGlobal(
    "fetch",
    async () => new Response(body, { headers: { "content-length": "10000001" } }),
  );
  await expect(
    getText("http://localhost/spec", { allowRead: true }).then(() => "accepted oversized source"),
  ).rejects.toThrow("10 MB");
  expect(consumed).toBe(false);
});

it("should_cancel_oversized_sources_when_streamed_bytes_exceed_the_limit", async () => {
  let consumed = 0;
  let cancelled = false;
  const chunk = new TextEncoder().encode("é".repeat(500_000));
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        consumed++;
        if (consumed === 16) controller.close();
        else controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  vi.stubGlobal("fetch", async () => new Response(body));
  await expect(
    getText("http://localhost/spec", { allowRead: true }).then(() => "accepted oversized source"),
  ).rejects.toThrow("10 MB");
  expect(consumed).toBe(11);
  expect(cancelled).toBe(true);
});

it("should_restrict_contract_probes_when_origin_differs", async () => {
  const server = await api([]);
  await expect(
    readOnlyFetch({ allowRead: true, origin: "http://localhost:9000" })(server.url),
  ).rejects.toThrow(/origin/i);
  expect(server.requests).toEqual([]);
});

it("should_require_production_consent_when_caller_labels_remote_as_staging", () => {
  expect(() =>
    assertRead("https://api.example.test/users", { allowRead: true, environment: "staging" }),
  ).toThrow("allow-production");
});

it.each([
  "10.0.0.1",
  "172.16.0.1",
  "172.31.255.255",
  "192.168.0.1",
  "[fc00::1]",
  "[fd12::1]",
  "169.254.1.1",
  "[fe80::1]",
])("should_require_production_consent_when_private_host_is_%s", (host) => {
  const url = `http://${host}`;
  expect(() => assertRead(url, { allowRead: true })).toThrow("allow-production");
  expect(() => assertRead(url, { allowRead: true, allowProduction: true })).not.toThrow();
  expect(() =>
    assertRead(`${url}/users`, { allowRead: true, nonProductionOrigin: url }),
  ).not.toThrow();
  expect(() =>
    assertRead(`${url}:8000/users`, { allowRead: true, nonProductionOrigin: url }),
  ).toThrow("allow-production");
  expect(() =>
    assertRead(url, { allowRead: true, environment: "production", nonProductionOrigin: url }),
  ).toThrow("allow-production");
});

it.each([
  "10.example.test",
  "172.16.example.test",
  "192.168.example.test",
  "api.internal",
  "nas.lan",
  "10.0.0.1.nip.io",
  "[::ffff:10.0.0.1]",
  "[::ffff:127.0.0.1]",
])("should_require_production_consent_when_hostname_may_resolve_to_private_address_%s", (host) => {
  expect(() => assertRead(`https://${host}`, { allowRead: true })).toThrow("allow-production");
});
