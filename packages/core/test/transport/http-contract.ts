import { describe, expect, it } from "vitest";
import type { RestAdapterOptions } from "../../src/openapi/rest-adapter.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type TransportOptions = Pick<
  RestAdapterOptions,
  "headers" | "fetch" | "recover" | "credentials" | "auth"
>;

export function httpContract(
  name: string,
  factory: (options: TransportOptions) => (signal?: AbortSignal) => Promise<unknown>,
) {
  describe(`${name} shared transport`, () => {
    it("should_reuse_recovered_session_when_stale_401_arrives_late", async () => {
      const delayed = deferred<Response>();
      const dispatched = deferred<void>();
      let calls = 0;
      let recoveries = 0;
      const request = factory({
        recover: async () => {
          recoveries++;
          return true;
        },
        fetch: async () => {
          calls++;
          if (calls === 1) return Response.json({ message: "Expired" }, { status: 401 });
          if (calls === 2) {
            dispatched.resolve();
            return delayed.promise;
          }
          return Response.json({ id: 1 });
        },
      });
      const first = request();
      const second = request();
      await dispatched.promise;
      await first;
      delayed.resolve(Response.json({ message: "Expired" }, { status: 401 }));
      await second;
      expect(recoveries).toBe(1);
      expect(calls).toBe(4);
    });

    it("should_cancel_promptly_when_headers_hook_never_settles", async () => {
      const started = deferred<void>();
      const never = deferred<Record<string, string>>();
      const controller = new AbortController();
      let dispatched = false;
      const request = factory({
        headers: () => {
          started.resolve();
          return never.promise;
        },
        fetch: async () => {
          dispatched = true;
          return Response.json({ id: 1 });
        },
      });
      const pending = request(controller.signal).catch((error: unknown) => error);
      await started.promise;
      controller.abort();
      const answer = await pending;
      expect(answer).toMatchObject({ kind: "network", delivery: "notSent" });
      expect(dispatched).toBe(false);
      never.resolve({});
    });

    it("should_cancel_one_waiter_when_shared_recovery_is_pending", async () => {
      const recovery = deferred<boolean>();
      const started = deferred<void>();
      const controller = new AbortController();
      let fresh = false;
      const request = factory({
        recover: () => {
          started.resolve();
          return recovery.promise;
        },
        fetch: async () =>
          fresh ? Response.json({ id: 1 }) : Response.json({ message: "Expired" }, { status: 401 }),
      });
      const pending = request(controller.signal).catch((error: unknown) => error);
      const other = request();
      await started.promise;
      controller.abort();
      const answer = await pending;
      expect(answer).toMatchObject({ kind: "network", delivery: "notSent" });
      fresh = true;
      recovery.resolve(true);
      await other;
    });

    it("should_send_credentials_include_when_unconfigured", async () => {
      let credentials: RequestCredentials | undefined;
      const request = factory({
        fetch: async (_url, init) => {
          credentials = init?.credentials;
          return Response.json({ id: 1 });
        },
      });
      await request();
      expect(credentials).toBe("include");
    });
  });
}
