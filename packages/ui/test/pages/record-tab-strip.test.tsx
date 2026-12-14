import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import {
  ACCOUNT_ID,
  ACCOUNTS_URL,
  accountHandlers,
  accountsAdmin,
  accountsState,
} from "../fixtures/accounts";
import { gate } from "../settled";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PHONE = { width: 390, height: 844 } as const;
const MANY = 40;
const SLACK = 1;
const TOKENS = Array.from({ length: MANY }, (_, index) => ({
  id: `k${String(index)}`,
  name: `Token ${String(index)}`,
  revokedAt: null,
}));

function activeInView(): boolean {
  const list = document.querySelector('[role="tablist"]');
  const active = list?.querySelector('[role="tab"][aria-selected="true"]');
  if (list == null || active == null) return false;
  const box = list.getBoundingClientRect();
  const tab = active.getBoundingClientRect();
  return tab.left >= box.left - SLACK && tab.right <= box.right + SLACK;
}

afterEach(() => cleanup());

describe("record tab strip on a phone", () => {
  it("should_keep_a_deep_linked_tab_in_view_after_its_count_arrives", async () => {
    const state = accountsState({ tokens: TOKENS });
    const count = gate();
    const late = http.get(`${ACCOUNTS_URL}/accounts/:id/tokens`, async () => {
      await count.passed();
      return HttpResponse.json({ items: TOKENS, total: MANY });
    });
    await renderShell(`/accounts/${ACCOUNT_ID}?tab=tokens`, {
      admin: accountsAdmin([late, ...accountHandlers(state)]),
      viewport: PHONE,
      records: {
        accounts: {
          tabs: [
            { id: "details", label: "Details", items: [] },
            { id: "billing", label: "Billing history", items: [], count: false },
            { id: "usage", label: "Usage and limits", items: [], count: false },
            { id: "tokens", label: "Access tokens", items: ["tokens"] },
          ],
        },
      },
    });
    const active = page.getByRole("tab", { name: /Access tokens/ });
    await expect.element(active).toBeVisible();
    count.open();
    await expect.poll(() => active.element().textContent).toContain(String(MANY));

    await expect.poll(activeInView).toBe(true);
  });
});
