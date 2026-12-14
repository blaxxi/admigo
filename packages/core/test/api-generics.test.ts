import { describe, expect, expectTypeOf, it } from "vitest";
import type { DataAdapter, GetManyResult } from "../src/adapter/index.js";
import { createAdmin, resolveConfig } from "../src/index.js";
import type { Admin, AdminResource, ListResult } from "../src/index.js";
import type { RecordMap } from "../src/admin/types.js";
import { fakeAdapter } from "./fake-adapter.js";
import { makeGenerated, makeResource } from "./factories.js";

type Product = { readonly id: number; readonly title: string };
type Customer = { readonly id: number; readonly email: string };
type Records = { readonly products: Product; readonly customers: Customer };
type DefaultRecord = Record<string, unknown>;

interface Order {
  readonly id: number;
  readonly total: number;
}
interface OrderRecords {
  readonly orders: Order;
}
type PrimitiveRecords = { readonly products: string };

const PRODUCT: Product = { id: 1, title: "Lamp" };

describe("record type parameters", () => {
  it("should_default_to_plain_records_when_no_type_argument_given", () => {
    expectTypeOf<AdminResource>().toEqualTypeOf<AdminResource<DefaultRecord>>();
    expectTypeOf<DataAdapter>().toEqualTypeOf<DataAdapter<DefaultRecord>>();
    expectTypeOf<GetManyResult>().toEqualTypeOf<GetManyResult<DefaultRecord>>();
    expectTypeOf<Parameters<Admin["resource"]>[0]>().toEqualTypeOf<string>();
  });

  it("should_type_records_when_reading_a_typed_resource", () => {
    type Products = AdminResource<Product>;

    expectTypeOf<ReturnType<Products["get"]>>().toEqualTypeOf<Promise<Product>>();
    expectTypeOf<ReturnType<Products["load"]>>().toEqualTypeOf<Promise<Product | undefined>>();
    expectTypeOf<ReturnType<Products["list"]>>().toEqualTypeOf<Promise<ListResult<Product>>>();
    expectTypeOf<ReturnType<Products["create"]>>().toEqualTypeOf<Promise<Product>>();
    expectTypeOf<Parameters<Products["create"]>[0]>().toEqualTypeOf<Partial<Product>>();
    expectTypeOf<Parameters<Products["update"]>[1]>().toEqualTypeOf<Partial<Product>>();
  });

  it("should_type_records_when_reading_a_typed_adapter", () => {
    type Adapter = DataAdapter<Product>;

    expectTypeOf<ReturnType<Adapter["get"]>>().toEqualTypeOf<Promise<Product>>();
    expectTypeOf<ReturnType<Adapter["list"]>>().toEqualTypeOf<Promise<ListResult<Product>>>();
    expectTypeOf<ReturnType<NonNullable<Adapter["getMany"]>>>().toEqualTypeOf<
      Promise<GetManyResult<Product>>
    >();
    expectTypeOf<GetManyResult<Product>["records"]>().toEqualTypeOf<readonly Product[]>();
  });

  it("should_type_handles_by_name_when_admin_has_a_record_map", () => {
    type TypedAdmin = Admin<Records>;

    expectTypeOf<Parameters<TypedAdmin["resource"]>[0]>().toEqualTypeOf<"products" | "customers">();
    expectTypeOf<TypedAdmin["resources"][number]>().toEqualTypeOf<
      AdminResource<Product> | AdminResource<Customer>
    >();
  });

  it("should_return_typed_records_when_admin_is_created_with_a_record_map", async () => {
    const config = resolveConfig(makeGenerated({ resources: [makeResource()] }));
    const { adapter } = fakeAdapter({ get: () => Promise.resolve({ ...PRODUCT }) });
    const admin = createAdmin<Records>(config, { adapter });

    const product = await admin.resource("products").get(PRODUCT.id);

    expectTypeOf(product).toEqualTypeOf<Product>();
    expect(product).toEqual(PRODUCT);
  });

  it("should_accept_interface_records_when_adapter_is_typed", () => {
    expectTypeOf<DataAdapter<Order>>().toExtend<
      Parameters<typeof createAdmin<OrderRecords>>[1]["adapter"]
    >();
    expectTypeOf<OrderRecords>().toExtend<RecordMap<OrderRecords>>();
    expectTypeOf<ReturnType<Admin<OrderRecords>["resource"]>>().toEqualTypeOf<
      AdminResource<Order>
    >();
  });

  it("should_reject_primitive_records_when_typing_record_map", () => {
    expectTypeOf<PrimitiveRecords>().not.toExtend<RecordMap<PrimitiveRecords>>();
  });
});
