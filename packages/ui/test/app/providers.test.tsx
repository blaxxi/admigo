import { createQuery } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { Providers } from "../../src/app/providers/providers";
import { useSession } from "../../src/entities/session";
import { listQuery } from "../../src/entities/resource";
import { createTestAdmin } from "../factories";
import { signedInAuth } from "../msw/auth";
import { lumen } from "../msw/lumen";

const RESOURCE = "products";
const UNAUTHORIZED = 401;

function Products({ resource }: { readonly resource: AdminResource }) {
  const { status } = useSession();
  const { isError } = useQuery({
    ...listQuery(resource, createQuery()),
    enabled: status.kind !== "checking",
  });
  return <p>{isError ? status.kind : "waiting"}</p>;
}

describe("Providers", () => {
  it("should_expire_the_session_when_a_query_fails_unauthorized", async () => {
    const admin = createTestAdmin([lumen.failList(RESOURCE, UNAUTHORIZED)]);

    const screen = await render(
      <Providers admin={admin} auth={signedInAuth()}>
        <Products resource={admin.resource(RESOURCE)} />
      </Providers>,
    );

    await expect.element(screen.getByText("expired")).toBeVisible();
  });

  it("should_end_the_session_when_sign_in_lives_outside_the_app", async () => {
    const admin = createTestAdmin([lumen.failList(RESOURCE, UNAUTHORIZED)]);

    const screen = await render(
      <Providers admin={admin}>
        <Products resource={admin.resource(RESOURCE)} />
      </Providers>,
    );

    await expect.element(screen.getByText("ended")).toBeVisible();
  });
});
