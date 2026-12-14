import assert from "node:assert/strict";
import { test } from "node:test";
import { signInForAutomation } from "../admin/src/app/automation-sign-in.ts";

const EMAIL = "lucia.moreno@cedar.test";
const PASSWORD = "teamflow-local-password";

type AuthMechanism = Parameters<typeof signInForAutomation>[0];
type AuthUser = Awaited<ReturnType<AuthMechanism["currentUser"]>>;

function fakeAuth(currentUser: () => Promise<AuthUser>) {
  const calls: string[] = [];
  const auth: AuthMechanism = {
    method: { kind: "external" },
    login: () => {
      calls.push("login");
      return Promise.resolve();
    },
    logout: () => {
      calls.push("logout");
      return Promise.resolve();
    },
    currentUser,
    headers: () => Promise.resolve({}),
    query: () => Promise.resolve({}),
    refresh: () => Promise.resolve(false),
  };
  return { auth, calls };
}

test("a failed user check signs in again without ending the account's other sessions", async () => {
  const { auth, calls } = fakeAuth(() => Promise.reject(new TypeError("Failed to fetch")));

  await signInForAutomation(auth, EMAIL, PASSWORD);

  assert.deepEqual(calls, ["login"]);
});

test("the automation account already signed in is kept", async () => {
  const { auth, calls } = fakeAuth(() =>
    Promise.resolve({ id: "20000000-0000-4000-8000-000000000049", email: EMAIL, name: EMAIL }),
  );

  await signInForAutomation(auth, EMAIL, PASSWORD);

  assert.deepEqual(calls, []);
});

test("another signed-in account is signed out before the automation account signs in", async () => {
  const { auth, calls } = fakeAuth(() =>
    Promise.resolve({
      id: "20000000-0000-4000-8000-000000000001",
      email: "maya.chen@northstar.test",
      name: "maya.chen@northstar.test",
    }),
  );

  await signInForAutomation(auth, EMAIL, PASSWORD);

  assert.deepEqual(calls, ["logout", "login"]);
});
