import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SHORT = { width: 1280, height: 480 } as const;
const MANY = 40;
const TOKENS = Array.from({ length: MANY }, (_, index) => ({
  id: `k${String(index)}`,
  name: `Token ${String(index)}`,
  revokedAt: null,
}));

function tokensList(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="related-list"][data-relation="tokens"]');
}

function scrolled(node: HTMLElement | null): number {
  let total = 0;
  for (let at = node?.parentElement; at; at = at.parentElement) total += at.scrollTop;
  return total;
}

afterEach(() => cleanup());

describe("record tab deep link scroll", () => {
  it("should_open_a_tab_named_like_its_relation_at_the_top", async () => {
    const state = accountsState({ tokens: TOKENS });
    await renderShell(`/accounts/${ACCOUNT_ID}?tab=tokens`, {
      admin: accountsAdmin(accountHandlers(state)),
      viewport: SHORT,
      records: {
        accounts: {
          tabs: [
            { id: "details", label: "Details", items: [] },
            { id: "tokens", label: "Tokens", items: ["tokens"], count: false },
          ],
        },
      },
    });
    await expect.poll(() => tokensList()?.textContent).toContain("Token 7");
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));

    expect(scrolled(tokensList())).toBe(0);
    await expect.element(page.getByRole("heading", { name: "Acme" })).toBeInViewport();
  });

  it("should_scroll_to_a_related_section_named_by_the_tab_param_outside_tab_panels", async () => {
    const state = accountsState({ tokens: TOKENS });
    await renderShell(`/accounts/${ACCOUNT_ID}?tab=tokens`, {
      admin: accountsAdmin(accountHandlers(state)),
      viewport: SHORT,
    });
    await expect.poll(() => tokensList()?.textContent).toContain("Token 7");
    await expect.poll(() => scrolled(tokensList())).toBeGreaterThan(0);
  });
});
