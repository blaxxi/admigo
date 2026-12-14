import { beforeAll, describe, expect, it } from "vitest";
import { assertAdapterContract } from "../../src/testing/index.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import type { PlainRecord, Query, ResourceDef } from "../../src/model/index.js";
import {
  authenticate,
  authUrl,
  cleanupLabels,
  createPostgrestAdapter,
  org,
  query,
  resource,
  running,
  schema,
  seedLabels,
  sessions,
  signIn,
  tag,
} from "./live.js";

function contractResource(): ResourceDef {
  const labels = resource("labels");
  return {
    ...labels,
    fields: labels.fields.map((field) => ({
      ...field,
      sortable: field.name === "name",
      filterOps:
        field.name === "id"
          ? ["eq", "in"]
          : field.name === "name"
            ? ["eq", "contains", "startsWith"]
            : [],
    })),
  };
}

async function harness(
  prefix: string,
  records: readonly PlainRecord[],
): Promise<AdapterContractHarness> {
  const labels = contractResource();
  const ids = records.map((r) => String(r["id"]));
  const missing = Array.from({ length: 101 }, () => crypto.randomUUID());
  let session = await signIn("maya.chen@northstar.test");
  let partial = false,
    blockRead = false,
    requests = 0,
    refreshes = 0,
    unauthorized = 0;
  let signalSent: () => void = () => undefined,
    openAuthGate: () => void = () => undefined;
  let dispatched = Promise.resolve(),
    authGate = Promise.resolve();
  const adapter = createPostgrestAdapter(schema.config, {
    maxIdsPerRequest: 1,
    gotrue: {
      url: authUrl,
      getSession: () => session,
      setSession: (next) => {
        session = next;
      },
    },
    fetch: async (input, init) => {
      requests++;
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      if (url.searchParams.get("grant_type") === "refresh_token") refreshes++;
      if (url.pathname === "/labels") {
        if (method === "GET") {
          url.searchParams.append("name", `imatch.^${prefix}`);
          if (!url.searchParams.has("order")) url.searchParams.set("order", "name.asc");
        }
        if (partial && method === "PATCH" && url.searchParams.get("id")?.includes(ids[1]!)) {
          const headers = new Headers(init?.headers);
          headers.set("Authorization", `Bearer ${sessions["member"]!.access_token}`);
          init = { ...init, headers };
        }
      }
      const response = await fetch(url, init);
      if (response.status === 401) {
        unauthorized++;
        if (unauthorized === 2) openAuthGate();
        await authGate;
      }
      if (partial && method === "PATCH" && url.searchParams.get("id")?.includes(ids[2]!)) {
        partial = false;
        await response.body?.cancel();
        throw new TypeError("Connection lost after the live response was dispatched");
      }
      if (blockRead && method === "GET" && url.pathname === "/labels") {
        blockRead = false;
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener(
            "abort",
            () => {
              void response.body?.cancel().catch(() => undefined);
              reject(signal.reason);
            },
            { once: true },
          );
          signalSent();
        });
      }
      return response;
    },
  });
  const selection = (filters: Query["filters"], sort: Query["sort"] = []): Query => ({
    ...query,
    filters,
    sort,
    page: { kind: "offset", page: 1, perPage: 3 },
  });
  return {
    mode: "fixture",
    adapter,
    resource: labels,
    records,
    missingId: crypto.randomUUID(),
    queries: [
      { query: selection([{ field: "id", op: "eq", value: ids[0] }]), records: [records[0]!] },
      {
        query: selection([{ field: "id", op: "in", value: [ids[0], ids[2]] }]),
        records: [records[0]!, records[2]!],
      },
      {
        query: selection([{ field: "name", op: "eq", value: records[0]!["name"] }]),
        records: [records[0]!],
      },
      {
        query: selection([{ field: "name", op: "contains", value: `${prefix} A` }]),
        records: records.slice(0, 2),
      },
      {
        query: selection([{ field: "name", op: "startsWith", value: `${prefix} A` }]),
        records: records.slice(0, 2),
      },
      { query: selection([], [{ field: "name", dir: "desc" }]), records: [...records].reverse() },
    ],
    getMany: {
      ids: [ids[2]!, ...missing, ids[0]!, ids[2]!],
      records: [records[2]!, records[0]!],
      missing,
    },
    bulk: {
      query: selection([{ field: "name", op: "startsWith", value: `${prefix} A` }]),
      except: [ids[1]!],
      ids: [ids[0]!],
    },
    writes: {
      create: { organization_id: org, name: `${prefix} C0`, color: "#112233" },
      update: { color: "#445566" },
    },
    observeState: async () => (await adapter.list(labels, selection([]))).items,
    failures: {
      validation: {
        prepare: () => undefined,
        data: { name: "" },
        status: 400,
        fields: {
          name: ['new row for relation "labels" violates check constraint "labels_name_check"'],
        },
      },
      bulk: {
        prepare: () => {
          partial = true;
        },
        succeeded: [ids[0]!],
        failed: [ids[1]!],
        unconfirmed: [ids[2]!],
      },
      unauthorized: {
        prepare: () => {
          session = { ...session, access_token: "expired.invalid.token" };
          unauthorized = 0;
          authGate = new Promise<void>((resolve) => {
            openAuthGate = resolve;
          });
        },
        recoveries: () => refreshes,
      },
      abort: {
        prepare: () => {
          blockRead = true;
          dispatched = new Promise<void>((resolve) => {
            signalSent = resolve;
          });
        },
        sent: () => dispatched,
        requests: () => requests,
      },
    },
  };
}

async function recordsFor(prefix: string): Promise<PlainRecord[]> {
  const records = await seedLabels(prefix);
  const owner = createPostgrestAdapter(schema.config, {
    headers: () => ({ Authorization: `Bearer ${sessions["owner"]!.access_token}` }),
  });
  for (const [i, suffix] of ["A0", "A1", "B0"].entries())
    records[i] = await owner.update(resource("labels"), String(records[i]!["id"]), {
      name: `${prefix} ${suffix}`,
    });
  return records;
}

describe.skipIf(!running)("PostgREST adapter contract against Teamflow", () => {
  beforeAll(authenticate, 30000);

  it("should_satisfy_read_only_contract_when_requests_reach_live_postgrest", async () => {
    const prefix = tag();
    try {
      const input = await harness(prefix, await recordsFor(prefix));
      await assertAdapterContract({ ...input, mode: "readOnly" });
    } finally {
      await cleanupLabels(prefix);
    }
  }, 30000);

  it("should_satisfy_mutating_contract_when_writes_are_confined_to_temporary_labels", async () => {
    const prefix = tag();
    try {
      const records = await recordsFor(prefix);
      const input = await harness(prefix, records);
      await assertAdapterContract(input);
      const surviving = (await input.observeState!()) as PlainRecord[];
      expect(surviving.map((r) => r["id"])).toEqual([records[1]!["id"], records[2]!["id"]]);
    } finally {
      await cleanupLabels(prefix);
    }
  }, 30000);
});
