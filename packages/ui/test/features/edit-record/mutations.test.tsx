import { createQuery } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useCreateRecord,
  useDeleteRecord,
  useUpdateRecord,
} from "../../../src/features/edit-record/model/mutations";
import { listQuery, useRecord } from "../../../src/entities/resource";
import { createQueryClient, keys } from "../../../src/shared/api";
import en from "../../../src/shared/i18n/locales/en/admigo";
import { toast } from "../../../src/shared/ui/ding";
import { createTestAdmin, product, productName, products } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";

const RESOURCE = "products";
const ID = 1;
const ORIGINAL_NAME = "Product 1";
const RENAMED = "Renamed product";
const SAVE = "Save";
const CREATE = "Create";
const DELETE = "Delete";
const LIST_SIZE = 3;
const UNPROCESSABLE = 422;
const FAILED = "failed";
const SAVED = "saved";
const PARENT = "categories";
const CHILDREN = "products";
const OTHER_PARENT = "customers";
const OTHER_CHILDREN = "orders";
const SEARCH_TERM = "prod";
const EMPTY_PAGE = { items: [], total: 0 };
const INVALID_NAME = {
  message: "The given data was invalid.",
  errors: { name: ["The name has already been taken."] },
};

const LEAVING = new Set(["closing", "exit"]);

function toastTitles(): string[] {
  return toast
    .getState()
    .toasts.filter(({ phase }) => !LEAVING.has(phase))
    .map(({ title }) => title);
}

function Rename({
  resource,
  quiet = false,
}: {
  readonly resource: AdminResource;
  readonly quiet?: boolean;
}) {
  const update = useUpdateRecord(resource, quiet ? { toast: false } : {});
  return (
    <div>
      <button type="button" onClick={() => update.mutate({ id: ID, data: { name: RENAMED } })}>
        {SAVE}
      </button>
      <output>{update.isError ? FAILED : update.isSuccess ? SAVED : ""}</output>
    </div>
  );
}

function RecordName({ resource }: { readonly resource: AdminResource }) {
  const { record, saving } = useRecord(resource, ID);
  const update = useUpdateRecord(resource);
  return (
    <div>
      <p aria-busy={saving}>{productName(record)}</p>
      <button type="button" onClick={() => update.mutate({ id: ID, data: { name: RENAMED } })}>
        {SAVE}
      </button>
    </div>
  );
}

function Writes({ resource }: { readonly resource: AdminResource }) {
  const create = useCreateRecord(resource);
  const remove = useDeleteRecord(resource);
  return (
    <div>
      <button type="button" onClick={() => create.mutate({ data: { name: RENAMED } })}>
        {CREATE}
      </button>
      <button type="button" onClick={() => remove.mutate(ID)}>
        {DELETE}
      </button>
      <output>{create.isSuccess || remove.isSuccess ? "done" : ""}</output>
    </div>
  );
}

afterEach(() => {
  toast.dismiss(undefined, { immediate: true });
});

describe("record mutations", () => {
  it("should_show_variables_optimistically_when_update_is_pending", async () => {
    const answer = Promise.withResolvers<void>();
    let stored = product(ID);
    const admin = createTestAdmin([
      lumen.record(RESOURCE, () => stored),
      lumen.update(RESOURCE, async () => {
        await answer.promise;
        stored = product(ID, { name: RENAMED });
        return stored;
      }),
    ]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    const screen = await renderWithProviders(<RecordName resource={admin.resource(RESOURCE)} />, {
      admin,
      client,
    });
    await expect.element(screen.getByText(ORIGINAL_NAME)).toBeVisible();

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByText(RENAMED)).toHaveAttribute("aria-busy", "true");
    expect(client.getQueryData(keys.record(RESOURCE, ID))).toMatchObject({
      name: { en: ORIGINAL_NAME },
    });
    answer.resolve();
    await expect.element(screen.getByText(RENAMED)).toHaveAttribute("aria-busy", "false");
  });

  it("should_invalidate_lists_when_create_settles", async () => {
    const listRequest = vi.fn();
    const records = products(LIST_SIZE);
    const admin = createTestAdmin([
      lumen.list(RESOURCE, records, async () => listRequest()),
      lumen.create(RESOURCE, product(LIST_SIZE + 1, { name: RENAMED })),
    ]);
    const resource = admin.resource(RESOURCE);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    await client.fetchQuery(listQuery(resource, createQuery()));
    const screen = await renderWithProviders(<Writes resource={resource} />, { admin, client });

    await screen.getByRole("button", { name: CREATE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent("done");
    expect(client.getQueryState(keys.list(RESOURCE, createQuery()))?.isInvalidated).toBe(true);
  });

  it("should_forget_record_when_delete_succeeds", async () => {
    const admin = createTestAdmin([
      lumen.record(RESOURCE, () => product(ID)),
      lumen.remove(RESOURCE),
    ]);
    const resource = admin.resource(RESOURCE);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    await client.fetchQuery({
      queryKey: keys.record(RESOURCE, ID),
      queryFn: () => resource.get(ID),
    });
    const screen = await renderWithProviders(<Writes resource={resource} />, { admin, client });

    await screen.getByRole("button", { name: DELETE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent("done");
    expect(client.getQueryData(keys.record(RESOURCE, ID))).toBeUndefined();
  });

  it("should_not_toast_when_update_fails_validation", async () => {
    const admin = createTestAdmin([lumen.rejectUpdate(RESOURCE, UNPROCESSABLE, INVALID_NAME)]);
    const screen = await renderWithProviders(<Rename resource={admin.resource(RESOURCE)} />, {
      admin,
    });

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent(FAILED);
    expect(toastTitles()).not.toContain(en.notifications.update.error);
    await expect.poll(toastTitles).toEqual([]);
  });

  it("should_show_unconfirmed_when_delivery_is_sent", async () => {
    const admin = createTestAdmin([lumen.dropUpdate(RESOURCE)]);
    const screen = await renderWithProviders(<Rename resource={admin.resource(RESOURCE)} />, {
      admin,
    });

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent(FAILED);
    await expect.poll(toastTitles).toEqual([en.notifications.update.unconfirmed]);
  });

  it("should_not_toast_when_toast_option_is_false", async () => {
    const admin = createTestAdmin([lumen.dropUpdate(RESOURCE)]);
    const screen = await renderWithProviders(<Rename resource={admin.resource(RESOURCE)} quiet />, {
      admin,
    });

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent(FAILED);
    expect(toastTitles()).toEqual([]);
  });

  it("should_invalidate_parent_related_list_when_child_is_updated", async () => {
    const admin = createTestAdmin([
      lumen.update(RESOURCE, async () => product(ID, { name: RENAMED })),
    ]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    const related = keys.related(PARENT, ID, CHILDREN, createQuery());
    const unrelated = keys.related(OTHER_PARENT, ID, OTHER_CHILDREN, createQuery());
    const search = keys.search(SEARCH_TERM);
    for (const key of [related, unrelated, search]) client.setQueryData(key, EMPTY_PAGE);
    const screen = await renderWithProviders(<Rename resource={admin.resource(RESOURCE)} />, {
      admin,
      client,
    });

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent(SAVED);
    expect(client.getQueryState(related)?.isInvalidated).toBe(true);
    expect(client.getQueryState(search)?.isInvalidated).toBe(true);
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
  });

  it("should_keep_saved_record_fresh_when_update_succeeds", async () => {
    const admin = createTestAdmin([
      lumen.update(RESOURCE, async () => product(ID, { name: RENAMED })),
    ]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    client.setQueryData(keys.record(RESOURCE, ID), product(ID));
    client.setQueryData(keys.list(RESOURCE, createQuery()), EMPTY_PAGE);
    const screen = await renderWithProviders(<Rename resource={admin.resource(RESOURCE)} />, {
      admin,
      client,
    });

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent(SAVED);
    expect(client.getQueryState(keys.record(RESOURCE, ID))?.isInvalidated).toBe(false);
    expect(client.getQueryData(keys.record(RESOURCE, ID))).toMatchObject({ name: RENAMED });
    expect(client.getQueryState(keys.list(RESOURCE, createQuery()))?.isInvalidated).toBe(true);
  });

  it("should_drop_variables_when_update_fails", async () => {
    const admin = createTestAdmin([
      lumen.record(RESOURCE, () => product(ID)),
      lumen.rejectUpdate(RESOURCE, UNPROCESSABLE, INVALID_NAME),
    ]);
    const screen = await renderWithProviders(<RecordName resource={admin.resource(RESOURCE)} />, {
      admin,
    });
    await expect.element(screen.getByText(ORIGINAL_NAME)).toBeVisible();

    await screen.getByRole("button", { name: SAVE }).click();

    await expect.element(screen.getByText(ORIGINAL_NAME)).toHaveAttribute("aria-busy", "false");
    await expect.element(screen.getByText(RENAMED)).not.toBeInTheDocument();
  });

  it("should_invalidate_lists_when_delete_settles", async () => {
    const admin = createTestAdmin([
      lumen.list(RESOURCE, products(LIST_SIZE)),
      lumen.remove(RESOURCE),
    ]);
    const resource = admin.resource(RESOURCE);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    await client.fetchQuery(listQuery(resource, createQuery()));
    const screen = await renderWithProviders(<Writes resource={resource} />, { admin, client });

    await screen.getByRole("button", { name: DELETE }).click();

    await expect.element(screen.getByRole("status")).toHaveTextContent("done");
    expect(client.getQueryState(keys.list(RESOURCE, createQuery()))?.isInvalidated).toBe(true);
  });
});
